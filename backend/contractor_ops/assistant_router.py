"""The assistant (Viola) for the managers the super admin chose (#661).

For a signed-in user: what is open to him, his consent, and the model's address. For the super admin: the list,
and the users of the app he chooses it from (#664; assistant_candidates.py).
The switches themselves stay where they were (config_router.py), and so does the super admins' own address of the
model: this file only adds. The guards of the model's address, in this order: the sentence (one line, 1 to 300
characters); the user — on the list, and agreed; the two switches and the key; the pace of this user (10 a minute,
200 a day, counted together with the super admins' address); what is remembered of the same sentence; and only
then the model, inside the cap of the month. Nothing of a sentence is kept or logged here.
#676a: the model's switch may stand on "all". Then the model's address is for everybody the assistant's own switch
shows her to, but the users the super admin blocked — each of them, too, only after he agreed; his consent is kept
by itself (assistant_everyone.py), and the super admin has the list of the blocked next to the list of the chosen.
Her notebook of a user (her memory, step 1; assistant_memory.py) has three addresses at the end of this file: the
signed-in user reads, writes and deletes his own lines, and nobody else's."""
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request

from contractor_ops.router import get_current_user, require_super_admin

router = APIRouter(prefix="/api")

NOT_FOUND = 'לא נמצא משתמש עם מספר הטלפון הזה.'
NO_USER = 'המשתמש לא נמצא. סגור את הרשימה, פתח אותה שוב ונסה שוב.'
FULL = 'ברשימה כבר {n} מנהלים. כדי להוסיף צריך קודם להסיר מישהו.'
BLOCKED_FULL = 'ברשימה כבר {n} חסומים. כדי להוסיף צריך קודם לשחרר מישהו.'
SUPER = 'מנהל מערכת שואל את המודל בכתובת משלו, ואי אפשר לחסום אותו.'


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


async def _about(db, user_id):
    """(his document in the list of the chosen | None, whether he is blocked, his own consent document | None)"""
    from contractor_ops.assistant_access import get_chosen
    from contractor_ops.assistant_everyone import get_consent, is_blocked
    return await get_chosen(db, user_id), await is_blocked(db, user_id), await get_consent(db, user_id)


# What the app asks once it knows the switch may show her to people who are not super admins: is THIS user on the
# list, is the model open to him, and did he agree. Nothing about anybody else — and a blocked user is not told
# that he is blocked: the model is simply not open to him.
@router.get("/assistant/access")
async def assistant_access(user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_access import CONSENT_VERSION, agreed, keeps, model_open
    db = get_db()
    doc, blocked, consent = await _about(db, user['id'])
    assistant_mode, model_mode, has_key, _ = await _switches(db)
    return {'chosen': doc is not None, 'model': model_open(assistant_mode, model_mode, has_key, doc, blocked),
            'consent': agreed(doc) or agreed(consent), 'consent_version': CONSENT_VERSION,
            'keeps': keeps(doc) or keeps(consent)}   # he agreed to a text that says a sentence she failed on is kept


# "מסכים, אפשר להתחיל": the consent of a user to the text he was shown. For a user of the list — and, on "all",
# for anybody the model is open to. It is kept by itself; for a chosen user also in the list, which shows who agreed.
@router.post("/assistant/consent")
async def assistant_agree(request: Request, user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_access import CONSENT_VERSION, KEEPS_SINCE, agree, known, model_open
    from contractor_ops.assistant_everyone import keep_consent
    version = (await _body(request)).get('version')   # the number of the text his app showed him: an app of before this step shows text 1
    if not known(version):
        raise HTTPException(status_code=400, detail='version must be a consent version that stands')
    db = get_db()
    doc, blocked, _ = await _about(db, user['id'])
    assistant_mode, model_mode, has_key, _ = await _switches(db)
    if doc is None and not model_open(assistant_mode, model_mode, has_key, doc, blocked):
        raise HTTPException(status_code=403, detail='not on the list')
    await keep_consent(db, user['id'], version)
    if doc is not None:
        await agree(db, user['id'], version)
    await _audit(db, 'assistant_consent', user['id'], {'agreed': True, 'version': version})
    return {'ok': True, 'consent': True, 'consent_version': CONSENT_VERSION, 'keeps': version >= KEEPS_SINCE}


# "ביטול ההסכמה": from this moment no sentence of his goes to the model. A chosen user stays on the list.
@router.delete("/assistant/consent")
async def assistant_withdraw(user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_access import CONSENT_VERSION, withdraw
    from contractor_ops.assistant_everyone import drop_consent
    db = get_db()
    listed = await withdraw(db, user['id'])
    own = await drop_consent(db, user['id'])
    if not (listed or own):
        raise HTTPException(status_code=403, detail='not on the list')
    await _audit(db, 'assistant_consent', user['id'], {'agreed': False, 'version': CONSENT_VERSION})
    return {'ok': True, 'consent': False, 'consent_version': CONSENT_VERSION, 'keeps': False}


# The model's address for a regular user: a chosen manager, or — on "all" — anybody the model is open to. The same
# question and the same answer as the super admins' address (config_router.admin_assistant_understand); only who may
# ask is decided differently (assistant_access.refusal).
@router.post("/assistant/understand")
async def assistant_understand(request: Request, user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_access import refusal
    from contractor_ops.assistant_model_client import ask
    from contractor_ops.assistant_model_usage import run_guarded
    from contractor_ops.assistant_understand import PER_DAY, PER_MINUTE, clean_buildings, clean_text, understand
    from contractor_ops.rate_limit import check_reminder_rate_limit
    body = await _body(request)
    text = clean_text(body.get('text'))
    if text is None:
        raise HTTPException(status_code=400, detail='text must be one sentence of 1 to 300 characters')
    db = get_db()
    doc, blocked, consent = await _about(db, user['id'])
    assistant_mode, model_mode, has_key, model = await _switches(db)
    why = refusal(assistant_mode, model_mode, has_key, doc, blocked, consent)
    if why == 'user':
        raise HTTPException(status_code=403, detail='not on the list')
    if why == 'consent':
        raise HTTPException(status_code=403, detail='no consent')
    if why is not None:
        raise HTTPException(status_code=409, detail='the model is off')
    if not (await check_reminder_rate_limit('assistant_understand_minute', user['id'], PER_MINUTE, 60)
            and await check_reminder_rate_limit('assistant_understand_day', user['id'], PER_DAY, 86400)):
        raise HTTPException(status_code=429, detail='too many questions')
    buildings = clean_buildings(body.get('buildings'))
    return await understand(db, actor_id=user['id'], model=model, text=text, ask=ask, run_guarded=run_guarded, buildings=buildings)


# ---- the list, for the super admin (the row "המנהלים שבחרתי" of the admin page)

async def _people(db, docs, consents=True) -> list:
    """A list as the admin page shows it: a name, a phone, a role and a project to know each person by — and, for
    the chosen (`consents`), whether he agreed: in the list, or by himself before he was chosen.
    `docs` = the documents of the list, in its order."""
    from contractor_ops.assistant_access import agreed
    from contractor_ops.assistant_candidates import describe
    from contractor_ops.assistant_everyone import consents_of
    ids = [d['_id'] for d in docs]
    if not ids:
        return []
    own = await consents_of(db, ids) if consents else {}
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
        said = d if agreed(d) else own.get(d['_id'])
        people.append({
            'user_id': d['_id'], 'exists': u is not None,
            'name': (u or {}).get('name') or '', 'phone': (u or {}).get('phone_e164') or '',
            **describe(u, [m for m in members if m.get('user_id') == d['_id']], name_of),   # 664: the same words as in the list he chooses from
            'added_at': d.get('added_at'),
            **({'consent': agreed(said), 'consent_at': said.get('consent_at') if agreed(said) else None} if consents else {}),
        })
    return people


async def _answer(db, **more) -> dict:
    from contractor_ops.assistant_access import MAX_CHOSEN, list_chosen
    return {'ok': True, **more, 'people': await _people(db, await list_chosen(db)), 'max': MAX_CHOSEN}


async def _blocked_answer(db, **more) -> dict:
    from contractor_ops.assistant_everyone import MAX_BLOCKED, list_blocked
    return {'ok': True, **more, 'people': await _people(db, await list_blocked(db), consents=False), 'max': MAX_BLOCKED}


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
    from contractor_ops.assistant_access import get_chosen, remove_chosen
    from contractor_ops.assistant_everyone import carry_consent
    db = get_db()
    await carry_consent(db, await get_chosen(db, user_id))    # 676a: the consent he gave is his own — it is asked for once
    removed = await remove_chosen(db, user_id)
    if removed:
        await _audit(db, 'assistant_chosen', user['id'], {'action': 'remove', 'user_id': user_id})
    return await _answer(db, removed=removed)


# ---- the blocked, for the super admin (the row "מי שחסמתי" of the admin page): the users the model stays closed
# for while its switch stands on "all". They are chosen from the same list of the app's users (admin_list_candidates).

@router.get("/admin/assistant/blocked")
async def admin_list_blocked(user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    return await _blocked_answer(get_db())


@router.post("/admin/assistant/blocked")
async def admin_add_blocked(request: Request, user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_everyone import MAX_BLOCKED, add_blocked
    wanted = (await _body(request)).get('user_id')
    if not isinstance(wanted, str) or not 1 <= len(wanted) <= 64:
        raise HTTPException(status_code=400, detail=NO_USER)
    db = get_db()
    target = await db.users.find_one({'id': wanted}, {'_id': 0, 'id': 1, 'platform_role': 1})
    if not target or not target.get('id'):
        raise HTTPException(status_code=404, detail=NO_USER)
    if target.get('platform_role') == 'super_admin':
        raise HTTPException(status_code=400, detail=SUPER)
    result = await add_blocked(db, target['id'], user['id'])
    if result == 'full':
        raise HTTPException(status_code=409, detail=BLOCKED_FULL.format(n=MAX_BLOCKED))
    if result == 'added':
        await _audit(db, 'assistant_blocked', user['id'], {'action': 'add', 'user_id': target['id']})
    return await _blocked_answer(db, added=result == 'added')


@router.delete("/admin/assistant/blocked/{user_id}")
async def admin_remove_blocked(user_id: str, user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_everyone import remove_blocked
    db = get_db()
    removed = await remove_blocked(db, user_id)
    if removed:
        await _audit(db, 'assistant_blocked', user['id'], {'action': 'remove', 'user_id': user_id})
    return await _blocked_answer(db, removed=removed)


# #679: her opening brief - what is relevant, right now, for this user in this project (assistant_brief.py: the
# list of what she looks for is open, and it lives there). The lines are for the roles that can act on them; a
# user of another role - and a user who is not in the project at all - gets no lines, not an error: her window
# then stays as it was, and nothing is told about a project that is not his. Nothing is written, and no model is asked.
@router.get("/assistant/brief/{project_id}")
async def assistant_brief(project_id: str, user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db, _get_project_role
    from contractor_ops.assistant_brief import lines, today
    role = await _get_project_role(user, project_id)
    return {'lines': await lines(get_db(), project_id, role, today())}


# Her notebook of the user (her memory, step 1; assistant_memory.py): what he asked her to remember. The three
# addresses are for the signed-in user and his own lines alone - no user id is taken from the request. A line is
# written or deleted at a pace (MEMORY_WRITES a minute; the notebook itself holds at most MAX_LINES lines), and
# the project that was open is kept next to a line only when it is a project he has a role in. Nothing of a line
# is logged, nothing is sent to anybody, and no model is asked.
MEMORY_WRITES = 20


@router.get("/assistant/memory")
async def assistant_memory(user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_memory import lines_of, shown
    return {'lines': shown(await lines_of(get_db(), user['id']))}


@router.post("/assistant/memory")
async def assistant_remember(request: Request, user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db, _get_project_role
    from contractor_ops.assistant_memory import clean, clean_project, keep, shown
    from contractor_ops.rate_limit import check_reminder_rate_limit
    body = await _body(request)
    if clean(body.get('text')) is None:
        raise HTTPException(status_code=400, detail='text must be one line of 1 to 300 characters')
    if not await check_reminder_rate_limit('assistant_memory_minute', user['id'], MEMORY_WRITES, 60):
        raise HTTPException(status_code=429, detail='too many lines')
    project_id = clean_project(body.get('project_id'))
    if project_id is not None and await _get_project_role(user, project_id) in (None, 'none'):
        project_id = None   # not a project of his: the line is kept without it
    status, lines = await keep(get_db(), user['id'], body.get('text'), project_id)
    return {'status': status, 'lines': shown(lines)}


@router.delete("/assistant/memory/{line_id}")
async def assistant_forget(line_id: str, user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db
    from contractor_ops.assistant_memory import forget, shown
    from contractor_ops.rate_limit import check_reminder_rate_limit
    if not await check_reminder_rate_limit('assistant_memory_minute', user['id'], MEMORY_WRITES, 60):
        raise HTTPException(status_code=429, detail='too many lines')
    done, lines = await forget(get_db(), user['id'], line_id)
    return {'status': 'forgotten' if done else 'missing', 'lines': shown(lines)}


# Where she did not do well (the oversight; assistant_miss.py). The app reports a miss by itself. Of every
# signed-in user its kind is counted (a number for the day - no sentence, no user). The sentence, and what she
# did with it, are kept only when the one who reports is a super admin - by the same two checks as the admin
# addresses (the phone list and the role) - or a user the model is open to who agreed to a consent text that says
# so (_may_keep: the server's own records decide). So a sentence of anybody else is never kept, whatever his app sent.
# A user reports at a pace (MISS_REPORTS a minute, MISS_REPORTS_DAY a day). Nothing of a sentence is logged, and
# no model is asked. The list itself is for super admins alone.
MISS_REPORTS = 20
MISS_REPORTS_DAY = 200


async def _may_keep(db, user_id) -> bool:
    """A sentence of a regular user may be kept: his sentences may go to the model at all (the gate of the model's
    address), and the consent he gave is to a text that says a sentence she failed on is kept."""
    from contractor_ops.assistant_access import keeps, may_ask
    doc, blocked, consent = await _about(db, user_id)
    assistant_mode, model_mode, has_key, _ = await _switches(db)
    return may_ask(assistant_mode, model_mode, has_key, doc, blocked, consent) and (keeps(doc) or keeps(consent))


@router.post("/assistant/miss")
async def assistant_miss(request: Request, user: dict = Depends(get_current_user)):
    from contractor_ops.router import get_db, _is_super_admin, is_super_admin_phone
    from contractor_ops import assistant_miss as miss
    from contractor_ops.rate_limit import check_reminder_rate_limit
    body = await _body(request)
    kind = miss.clean_kind(body.get('kind'))
    if kind is None:
        raise HTTPException(status_code=400, detail='kind must be one of: wrong, silent, cannot')
    if not (await check_reminder_rate_limit('assistant_miss_minute', user['id'], MISS_REPORTS, 60)
            and await check_reminder_rate_limit('assistant_miss_day', user['id'], MISS_REPORTS_DAY, 86400)):
        raise HTTPException(status_code=429, detail='too many reports')
    why = miss.clean_why(kind, body.get('why'))
    await miss.count(get_db(), kind, why)
    admin = _is_super_admin(user) and bool(is_super_admin_phone(user.get('phone_e164', '')).get('matched'))
    allowed = admin or (isinstance(body.get('text'), str) and await _may_keep(get_db(), user['id']))
    kept = allowed and await miss.keep(get_db(), kind, why, body.get('text'), body.get('did'))
    return {'ok': True, 'kept': bool(kept)}


@router.get("/admin/assistant/misses")
async def assistant_misses(user: dict = Depends(require_super_admin)):
    from contractor_ops.router import get_db
    from contractor_ops import assistant_miss as miss
    return await miss.read(get_db())
