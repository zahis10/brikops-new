from fastapi import APIRouter, Depends, HTTPException, Request

from contractor_ops.router import require_super_admin

router = APIRouter(prefix="/api")


# NOTE: Intentionally unauthenticated.
# Frontend needs feature flags before login to show/hide UI elements.
@router.get("/config/features")
async def get_feature_flags():
    from config import ENABLE_ONBOARDING_V2, ENABLE_DEFECTS_V2
    from contractor_ops.billing import BILLING_V1_ENABLED
    from contractor_ops.router import get_db, logger
    from contractor_ops.platform_flags import get_defect_ai_mode, get_assistant_mode
    try:
        defect_ai_mode = await get_defect_ai_mode(get_db())
    except Exception as exc:
        logger.warning("Failed to read defect AI mode: %s", exc)
        defect_ai_mode = False
    try:
        assistant_mode = await get_assistant_mode(get_db())
    except Exception as exc:
        logger.warning("Failed to read assistant mode: %s", exc)
        assistant_mode = 'off'
    return {
        "feature_flags": {
            "onboarding_v2": ENABLE_ONBOARDING_V2,
            "billing_v1_enabled": BILLING_V1_ENABLED,
            "defects_v2": ENABLE_DEFECTS_V2,
            "defect_ai_mode": defect_ai_mode,
            "assistant_mode": assistant_mode,
        }
    }


# The assistant's switch for the whole platform (off / admin / chosen / all). Super admin only.
# The public read is "assistant_mode" in /config/features above.
@router.get("/admin/config/assistant-mode")
async def admin_get_assistant_mode(user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    from contractor_ops.platform_flags import ASSISTANT_MODE_KEY, coerce_mode
    doc = await get_db().app_config.find_one({'key': ASSISTANT_MODE_KEY}, {'_id': 0})
    return {'mode': coerce_mode(doc), 'updated_at': (doc or {}).get('updated_at'),
            'updated_by': (doc or {}).get('updated_by')}


@router.patch("/admin/config/assistant-mode")
async def admin_set_assistant_mode(request: Request, user: dict = Depends(require_super_admin)):
    import uuid
    from contractor_ops.router import get_db
    from contractor_ops.platform_flags import ASSISTANT_MODES, set_assistant_mode
    try:
        body = await request.json()
    except Exception:
        body = None
    mode = body.get('mode') if isinstance(body, dict) else None
    if not isinstance(mode, str) or mode not in ASSISTANT_MODES:
        raise HTTPException(status_code=400, detail='mode must be one of: off, admin, chosen, all')
    db = get_db()
    stored = await set_assistant_mode(db, mode, user['id'])
    await db.audit_events.insert_one({
        'id': str(uuid.uuid4()), 'event_type': 'set_assistant_mode', 'entity_type': 'platform',
        'actor_id': user['id'], 'payload': {'mode': mode},
        'created_at': stored['updated_at'],
    })
    return {'ok': True, 'mode': mode, 'updated_at': stored['updated_at'], 'updated_by': user['id']}


# The AI model behind the assistant: its own switch (off / admin / chosen), which model is used, the cap of the month, and a
# connection test. Super admin only. The key of the provider never leaves the server: these answers say only
# whether one is configured.
def _model_answer(settings: dict) -> dict:
    from contractor_ops.assistant_model import MODELS, MODEL_MODES, DEFAULT_MODEL, key_configured
    return {**settings, 'modes': list(MODEL_MODES), 'models': list(MODELS), 'default_model': DEFAULT_MODEL,
            'key_configured': key_configured()}


@router.get("/admin/config/assistant-model")
async def admin_get_assistant_model(user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_model import get_model_settings
    from contractor_ops.assistant_model_usage import month_summary
    db = get_db()
    return {**_model_answer(await get_model_settings(db)), 'usage': await month_summary(db)}


@router.patch("/admin/config/assistant-model")
async def admin_set_assistant_model(request: Request, user: dict = Depends(require_super_admin)):
    import uuid
    from datetime import datetime, timezone
    from contractor_ops.router import get_db
    from contractor_ops.assistant_model import MODELS, MODEL_MODES, get_model_settings, key_configured, set_model_settings
    from contractor_ops.assistant_model_usage import CAPS_USD, month_summary, set_cap_usd
    try:
        body = await request.json()
    except Exception:
        body = None
    mode = body.get('mode') if isinstance(body, dict) else None
    model = body.get('model') if isinstance(body, dict) else None
    cap = body.get('cap_usd') if isinstance(body, dict) else None
    if mode is None and model is None and cap is None:
        raise HTTPException(status_code=400, detail='mode, model or cap_usd is required')
    if mode is not None and (not isinstance(mode, str) or mode not in MODEL_MODES):
        raise HTTPException(status_code=400, detail='mode must be one of: ' + ', '.join(MODEL_MODES))
    if model is not None and (not isinstance(model, str) or model not in MODELS):
        raise HTTPException(status_code=400, detail='unknown model')
    if cap is not None and (type(cap) is not int or cap not in CAPS_USD):
        raise HTTPException(status_code=400, detail='cap_usd must be one of: ' + ', '.join(str(c) for c in CAPS_USD))
    if mode is not None and mode != 'off' and not key_configured():
        raise HTTPException(status_code=409, detail='אי אפשר להפעיל את המודל: בשרת לא מוגדר מפתח.')
    db = get_db()
    if mode is not None or model is not None:
        await set_model_settings(db, user['id'], mode=mode, model=model)
    if cap is not None:
        await set_cap_usd(db, cap, user['id'])
    sent = (('mode', mode), ('model', model), ('cap_usd', cap))
    await db.audit_events.insert_one({
        'id': str(uuid.uuid4()), 'event_type': 'set_assistant_model', 'entity_type': 'platform',
        'actor_id': user['id'], 'payload': {k: v for k, v in sent if v is not None},
        'created_at': datetime.now(timezone.utc).isoformat(),
    })
    return {'ok': True, **_model_answer(await get_model_settings(db)), 'usage': await month_summary(db)}


# The connection test: one small real request to the model that is chosen now. It sends a fixed text — nothing of a
# user, nothing of the app. The guards, in this order: the model's own switch, the key, the pace (5 a minute), and
# the cap of the month (the worst case of the call is reserved before it goes out).
_TEST_SYSTEM = 'This is a connection test. Reply with the single word: OK'
_TEST_USER = 'ping'
_TEST_MAX_TOKENS = 64
_TEST_MAX_INPUT_TOKENS = 200
_TEST_PER_MINUTE = 5


@router.post("/admin/config/assistant-model/test")
async def admin_test_assistant_model(user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_model import get_model_settings, key_configured
    from contractor_ops.assistant_model_client import ask, explain
    from contractor_ops.assistant_model_usage import month_summary, run_guarded
    from contractor_ops.rate_limit import check_reminder_rate_limit
    db = get_db()
    settings = await get_model_settings(db)
    if settings['mode'] == 'off':
        raise HTTPException(status_code=409, detail='המודל כבוי. כדי לבדוק חיבור צריך להדליק "רק אני".')
    if not key_configured():
        raise HTTPException(status_code=409, detail='אי אפשר לבדוק חיבור: בשרת לא מוגדר מפתח.')
    if not await check_reminder_rate_limit('assistant_model_test', user['id'], _TEST_PER_MINUTE, 60):
        raise HTTPException(status_code=429, detail='יותר מדי בדיקות. נסה שוב בעוד דקה.')
    model = settings['model']
    answer = await run_guarded(
        db, kind='test', actor_id=user['id'], model=model,
        max_input_tokens=_TEST_MAX_INPUT_TOKENS, max_tokens=_TEST_MAX_TOKENS,
        call=lambda: ask(model, _TEST_SYSTEM, _TEST_USER, _TEST_MAX_TOKENS),
    )
    if answer is None:
        raise HTTPException(status_code=429, detail='הגעת לתקרה החודשית. השרת לא פונה למודל עד שהחודש יתחלף או שהתקרה תעלה.')
    failed = None if answer['ok'] else {k: answer[k] for k in ('status', 'error', 'message', 'request_id')}
    return {'ok': answer['ok'], 'model': model, 'message': explain(answer), 'duration_ms': answer['duration_ms'],
            'input_tokens': answer['input_tokens'], 'output_tokens': answer['output_tokens'],
            'cost_usd': answer['cost_usd'], 'provider': failed, 'usage': await month_summary(db)}


# What Viola asks the model when her own rules did not understand a sentence: which page of the project was meant.
# For super admins only (the managers they chose ask through assistant_router.py). The guards, in this order: the sentence
# itself (one line, 1 to 300 characters), the model's switch and the key, the pace of this user (10 a minute, 200 a
# day), what is remembered of the same sentence — and only then the model, inside the cap of the month.
@router.post("/admin/assistant/understand")
async def admin_assistant_understand(request: Request, user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_model import get_model_settings, key_configured
    from contractor_ops.assistant_model_client import ask
    from contractor_ops.assistant_model_usage import run_guarded
    from contractor_ops.assistant_understand import PER_DAY, PER_MINUTE, clean_buildings, clean_text, understand
    from contractor_ops.assistant_understand_known import known_of
    from contractor_ops.assistant_memory import clean_project, lines_of
    from contractor_ops.utils.timezone import israel_today
    from contractor_ops.rate_limit import check_reminder_rate_limit
    try:
        body = await request.json()
    except Exception:
        body = None
    text = clean_text(body.get('text') if isinstance(body, dict) else None)
    if text is None:
        raise HTTPException(status_code=400, detail='text must be one sentence of 1 to 300 characters')
    db = get_db()
    settings = await get_model_settings(db)
    if settings['mode'] == 'off' or not key_configured():
        raise HTTPException(status_code=409, detail='the model is off')
    if not (await check_reminder_rate_limit('assistant_understand_minute', user['id'], PER_MINUTE, 60)
            and await check_reminder_rate_limit('assistant_understand_day', user['id'], PER_DAY, 86400)):
        raise HTTPException(status_code=429, detail='too many questions')
    # #651: the names of the project's buildings may come with the sentence; names that are not as they should be are simply not used
    buildings = clean_buildings(body.get('buildings'))
    # She uses what she knows - super admins first: the lines of this admin's own notebook that were told in the project he is in go with the sentence
    project_id = clean_project(body.get('project_id'))   # it is only compared with the project of a line: nothing of the project is read by it
    known = known_of(await lines_of(db, user['id']), project_id, clean_text)
    # Before she asks, she looks in her notebook: her window sends a sentence her own rules already read, only because a line might answer her question
    # which building ("only_known"). When nothing was told in this project there is nothing to look in: the model is not asked, and nothing is spent.
    if body.get('only_known') is True and not known:
        return {'page': None, 'reading': None, 'source': 'unknown'}
    return await understand(db, actor_id=user['id'], model=settings['model'], text=text, ask=ask, run_guarded=run_guarded, buildings=buildings,
                            known=known or None, today=israel_today())
