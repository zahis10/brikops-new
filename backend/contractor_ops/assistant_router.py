"""The assistant (Viola) for the managers the super admin chose (#661).

For a signed-in user: what is open to him, his consent, and the model's address. For the super admin: the list,
and the users of the app he chooses it from (#664; assistant_candidates.py).
The switches themselves stay where they were (config_router.py), and so does the super admins' own address of the
model: this file only adds. The guards of the model's address, in this order: the sentence (one line, 1 to 300
characters); the user — on the list, and agreed; the two switches and the key; the pace of this user (10 a minute,
200 a day, counted together with the super admins' address); what is remembered of the same sentence; and only
then the model, inside the cap of the month. Nothing of a sentence is kept or logged here."""
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request

from contractor_ops.router import get_current_user, require_super_admin

router = APIRouter(prefix="/api")

NOT_FOUND = 'לא נמצא משתמש עם מספר הטלפון הזה.'
NO_USER = 'המשתמש לא נמצא. סגור את הרשימה, פתח אותה שוב ונסה שוב.'
FULL = 'ברשימה כבר {n} מנהלים. כדי להוסיף צריך קודם להסיר מישהו.'


async def _body(request: Request):
    try:
        body = await request.json()
    except Exception:
        body = None
    return body if isinstance(body, dict) else {}


async def _switches(db):
    """(the assistant's switch, the model's switch, whether the server has a key, the model that is chosen now)"""
    from contractor_ops.assistant_model import get_model_settings, key_configured
    from contractor_ops.platform_flags import get_assistant_mode
    settings = await get_model_settings(db)
    return await get_assistant_mode(db), settings['mode'], key_configured(), settings['model']


async def _audit(db, event_type: str, actor_id: str, payload: dict):
    await db.audit_events.insert_one({
        'id': str(uuid.uuid4()), 'event_type': event_type, 'entity_type': 'platform',
        'actor_id': actor_id, 'payload': payload, 'created_at': datetime.now(timezone.utc).isoformat(),
    })


# What the app asks once it knows the switch may show her to people who are not super admins: is THIS user on the
# list, is the model open to him, and did he agree. Nothing about anybody else.
@router.get("/assistant/access")
async def assistant_access(user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_access import CONSENT_VERSION, agreed, get_chosen, model_open
    db = get_db()
    doc = await get_chosen(db, user['id'])
    assistant_mode, model_mode, has_key, _ = await _switches(db)
    return {'chosen': doc is not None, 'model': model_open(assistant_mode, model_mode, has_key, doc),
            'consent': agreed(doc), 'consent_version': CONSENT_VERSION}


# "מסכים, אפשר להתחיל": the consent of a chosen user to the text he was shown. Only for a user of the list.
@router.post("/assistant/consent")
async def assistant_agree(request: Request, user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_access import CONSENT_VERSION, agree
    version = (await _body(request)).get('version')
    if type(version) is not int or version != CONSENT_VERSION:
        raise HTTPException(status_code=400, detail='version must be the consent version of today')
    db = get_db()
    if not await agree(db, user['id'], version):
        raise HTTPException(status_code=403, detail='not on the list')
    await _audit(db, 'assistant_consent', user['id'], {'agreed': True, 'version': CONSENT_VERSION})
    return {'ok': True, 'consent': True, 'consent_version': CONSENT_VERSION}


# "ביטול ההסכמה": from this moment no sentence of his goes to the model. He stays on the list.
@router.delete("/assistant/consent")
async def assistant_withdraw(user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_access import CONSENT_VERSION, withdraw
    db = get_db()
    if not await withdraw(db, user['id']):
        raise HTTPException(status_code=403, detail='not on the list')
    await _audit(db, 'assistant_consent', user['id'], {'agreed': False, 'version': CONSENT_VERSION})
    return {'ok': True, 'consent': False, 'consent_version': CONSENT_VERSION}


# The model's address for a chosen manager. The same question and the same answer as the super admins' address
# (config_router.admin_assistant_understand); only who may ask is decided differently.
@router.post("/assistant/understand")
async def assistant_understand(request: Request, user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_access import agreed, get_chosen, may_ask
    from contractor_ops.assistant_model_client import ask
    from contractor_ops.assistant_model_usage import run_guarded
    from contractor_ops.assistant_understand import PER_DAY, PER_MINUTE, clean_buildings, clean_text, understand
    from contractor_ops.rate_limit import check_reminder_rate_limit
    body = await _body(request)
    text = clean_text(body.get('text'))
    if text is None:
        raise HTTPException(status_code=400, detail='text must be one sentence of 1 to 300 characters')
    db = get_db()
    doc = await get_chosen(db, user['id'])
    if doc is None:
        raise HTTPException(status_code=403, detail='not on the list')
    if not agreed(doc):
        raise HTTPException(status_code=403, detail='no consent')
    assistant_mode, model_mode, has_key, model = await _switches(db)
    if not may_ask(assistant_mode, model_mode, has_key, doc):
        raise HTTPException(status_code=409, detail='the model is off')
    if not (await check_reminder_rate_limit('assistant_understand_minute', user['id'], PER_MINUTE, 60)
            and await check_reminder_rate_limit('assistant_understand_day', user['id'], PER_DAY, 86400)):
        raise HTTPException(status_code=429, detail='too many questions')
    buildings = clean_buildings(body.get('buildings'))
    return await understand(db, actor_id=user['id'], model=model, text=text, ask=ask, run_guarded=run_guarded, buildings=buildings)


# ---- the list, for the super admin (the row "המנהלים שבחרתי" of the admin page)

async def _people(db) -> list:
    """The list as the admin page shows it: a name, a phone, a role and a project to know the person by, and whether he agreed."""
    from contractor_ops.assistant_access import agreed, list_chosen
    from contractor_ops.assistant_candidates import describe
    docs = await list_chosen(db)
    ids = [d['_id'] for d in docs]
    if not ids:
        return []
    users = await db.users.find({'id': {'$in': ids}}, {'_id': 0, 'id': 1, 'name': 1, 'phone_e164': 1, 'role': 1}).to_list(len(ids))
    by_id = {u['id']: u for u in users}
    members = await db.project_memberships.find(
        {'user_id': {'$in': ids}}, {'_id': 0, 'user_id': 1, 'project_id': 1, 'role': 1},
    ).to_list(1000)
    project_ids = list({m['project_id'] for m in members if m.get('project_id')})
    projects = await db.projects.find({'id': {'$in': project_ids}}, {'_id': 0, 'id': 1, 'name': 1}).to_list(len(project_ids)) if project_ids else []
    name_of = {p['id']: p.get('name') or '' for p in projects}
    people = []
    for d in docs:
        u = by_id.get(d['_id'])
        people.append({
            'user_id': d['_id'], 'exists': u is not None,
            'name': (u or {}).get('name') or '', 'phone': (u or {}).get('phone_e164') or '',
            **describe(u, [m for m in members if m.get('user_id') == d['_id']], name_of),   # 664: the same words as in the list he chooses from
            'added_at': d.get('added_at'), 'consent': agreed(d), 'consent_at': d.get('consent_at') if agreed(d) else None,
        })
    return people


async def _answer(db, **more) -> dict:
    from contractor_ops.assistant_access import MAX_CHOSEN
    return {'ok': True, **more, 'people': await _people(db), 'max': MAX_CHOSEN}


@router.get("/admin/assistant/chosen")
async def admin_list_chosen(user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    return await _answer(get_db())


# 664: the users of the app, for the list he chooses from — a name, a role and a project of each; no phone, no e-mail.
@router.get("/admin/assistant/candidates")
async def admin_list_candidates(q: str = '', user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_candidates import list_candidates
    return await list_candidates(get_db(), q)


@router.post("/admin/assistant/chosen")
async def admin_add_chosen(request: Request, user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_access import MAX_CHOSEN, add_chosen
    from contractor_ops.phone_utils import normalize_israeli_phone
    body = await _body(request)
    db = get_db()
    if body.get('user_id') is not None:      # 664: chosen from the list — the id itself, and only a plain one
        wanted = body['user_id']
        if not isinstance(wanted, str) or not 1 <= len(wanted) <= 64:
            raise HTTPException(status_code=400, detail=NO_USER)
        target = await db.users.find_one({'id': wanted}, {'_id': 0, 'id': 1})
        if not target or not target.get('id'):
            raise HTTPException(status_code=404, detail=NO_USER)
    else:                                    # by a phone number: the way of 661, kept for an app that was not refreshed yet
        try:
            phone = normalize_israeli_phone(body.get('phone'))['phone_e164']
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        target = await db.users.find_one({'phone_e164': phone}, {'_id': 0, 'id': 1})
        if not target or not target.get('id'):
            raise HTTPException(status_code=404, detail=NOT_FOUND)
    result = await add_chosen(db, target['id'], user['id'])
    if result == 'full':
        raise HTTPException(status_code=409, detail=FULL.format(n=MAX_CHOSEN))
    if result == 'added':
        await _audit(db, 'assistant_chosen', user['id'], {'action': 'add', 'user_id': target['id']})
    return await _answer(db, added=result == 'added')


@router.delete("/admin/assistant/chosen/{user_id}")
async def admin_remove_chosen(user_id: str, user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_access import remove_chosen
    db = get_db()
    removed = await remove_chosen(db, user_id)
    if removed:
        await _audit(db, 'assistant_chosen', user['id'], {'action': 'remove', 'user_id': user_id})
    return await _answer(db, removed=removed)
