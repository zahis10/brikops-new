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


# The assistant's switch for the whole platform (off / admin / all). Super admin only.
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
        raise HTTPException(status_code=400, detail='mode must be one of: off, admin, all')
    db = get_db()
    stored = await set_assistant_mode(db, mode, user['id'])
    await db.audit_events.insert_one({
        'id': str(uuid.uuid4()), 'event_type': 'set_assistant_mode', 'entity_type': 'platform',
        'actor_id': user['id'], 'payload': {'mode': mode},
        'created_at': stored['updated_at'],
    })
    return {'ok': True, 'mode': mode, 'updated_at': stored['updated_at'], 'updated_by': user['id']}


# The AI model behind the assistant: its own switch (off / admin) and which model is used. Super admin only.
# The key of the provider never leaves the server: these answers say only whether one is configured.
def _model_answer(settings: dict) -> dict:
    from contractor_ops.assistant_model import MODELS, MODEL_MODES, DEFAULT_MODEL, key_configured
    return {**settings, 'modes': list(MODEL_MODES), 'models': list(MODELS), 'default_model': DEFAULT_MODEL,
            'key_configured': key_configured()}


@router.get("/admin/config/assistant-model")
async def admin_get_assistant_model(user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_model import get_model_settings
    return _model_answer(await get_model_settings(get_db()))


@router.patch("/admin/config/assistant-model")
async def admin_set_assistant_model(request: Request, user: dict = Depends(require_super_admin)):
    import uuid
    from contractor_ops.router import get_db
    from contractor_ops.assistant_model import MODELS, MODEL_MODES, key_configured, set_model_settings
    try:
        body = await request.json()
    except Exception:
        body = None
    mode = body.get('mode') if isinstance(body, dict) else None
    model = body.get('model') if isinstance(body, dict) else None
    if mode is None and model is None:
        raise HTTPException(status_code=400, detail='mode or model is required')
    if mode is not None and (not isinstance(mode, str) or mode not in MODEL_MODES):
        raise HTTPException(status_code=400, detail='mode must be one of: off, admin')
    if model is not None and (not isinstance(model, str) or model not in MODELS):
        raise HTTPException(status_code=400, detail='unknown model')
    if mode is not None and mode != 'off' and not key_configured():
        raise HTTPException(status_code=409, detail='אי אפשר להפעיל את המודל: בשרת לא מוגדר מפתח.')
    db = get_db()
    settings = await set_model_settings(db, user['id'], mode=mode, model=model)
    await db.audit_events.insert_one({
        'id': str(uuid.uuid4()), 'event_type': 'set_assistant_model', 'entity_type': 'platform',
        'actor_id': user['id'], 'payload': {k: v for k, v in (('mode', mode), ('model', model)) if v is not None},
        'created_at': settings['updated_at'],
    })
    return {'ok': True, **_model_answer(settings)}
