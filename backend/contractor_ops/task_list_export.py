"""#652 — the list of the defects, as the list page shows it filtered, as one file (Excel or PDF).

The request carries the fields the list page itself sends to GET /api/tasks for the list that is on the screen, and nothing
else. The list is not built again here: the list's own function (tasks_router.list_tasks) is asked, page after page, with those
fields and with the same user — so the file holds the defects that user sees in that list, by the same rules of who may see
what, and all of them (the screen loads 50 at a time). The file is built by the functions that build the export of a building
and of an apartment (export_router), so it has the same columns and the same look.
Who may: whoever may export the whole project today — its project manager, and a super admin.
The parts of the server this needs are handed in (the database, the list's function, the module of the builders): the module
itself opens nothing, and its tests run without a server."""
import inspect
import re
from datetime import datetime, timezone
from typing import Optional
from urllib.parse import quote

from fastapi import HTTPException
from pydantic import BaseModel, Field
from starlette.responses import StreamingResponse

PAGE = 200            # the most the list gives in one answer
MAX_TASKS = 100000    # of one file — what the export of a project reads at most
FORMATS = ('excel', 'pdf')
ALL_BUILDINGS = 'כל הבניינים'
FIELDS = ('building_id', 'unit_id', 'status', 'status_in', 'assignee_id', 'company_id', 'bucket_key', 'q')   # of the list, each a text
# control characters and invisible ones (zero-width, direction marks): never part of a text that is printed in a file
_DROP = re.compile('[' + ''.join(chr(a) + '-' + chr(b) for a, b in (
    (0x00, 0x1f), (0x7f, 0x9f), (0x200b, 0x200f), (0x202a, 0x202e), (0x2060, 0x2069), (0xfeff, 0xfeff))) + ']')
# the three characters the PDF builder reads as markup. They are left out, not written as entities: the builder puts the
# line in right-to-left order before it reads it, and an entity does not survive that
_MARKUP = re.compile('[<>&]')


class TaskListExportRequest(BaseModel):
    """The fields of the list (as GET /api/tasks takes them), the page's own words for what is filtered, and the kind of file."""
    project_id: str = Field(min_length=1, max_length=64)
    status: Optional[str] = Field(default=None, max_length=64)
    status_in: Optional[str] = Field(default=None, max_length=300)
    bucket_key: Optional[str] = Field(default=None, max_length=64)
    assignee_id: Optional[str] = Field(default=None, max_length=64)
    overdue: Optional[bool] = None
    q: Optional[str] = Field(default=None, max_length=200)
    unit_id: Optional[str] = Field(default=None, max_length=64)
    building_id: Optional[str] = Field(default=None, max_length=64)
    company_id: Optional[str] = Field(default=None, max_length=64)
    label: Optional[str] = Field(default=None, max_length=300)
    format: Optional[str] = 'excel'


def clean_label(value):
    """The page's words for what is filtered, as they may be printed in the file: one line, no control or invisible characters,
    and none of the characters the PDF builder reads as markup. Empty -> None."""
    if not isinstance(value, str):
        return None
    return ' '.join(_MARKUP.sub(' ', _DROP.sub(' ', value)).split()) or None


def plain_defaults(list_tasks):
    """What the list's function works with for each field that is not sent. It is called here as a plain function, not through
    the web framework — so its declared defaults are the framework's descriptions of the fields (Query(None), Query(50, ...)),
    not values. Each one is opened to the value it stands for; a field that has no value is left out, and the call then fails
    loudly. So a field the list gets one day is simply "not sent" from here, and never a filter by mistake."""
    out = {}
    for name, p in inspect.signature(list_tasks).parameters.items():
        if p.kind in (p.VAR_POSITIONAL, p.VAR_KEYWORD) or p.default is p.empty:
            continue
        value = p.default
        if type(value).__module__.split('.')[0] == 'fastapi':
            value = getattr(value, 'default', None)
        if value is ... or type(value).__name__ == 'PydanticUndefinedType':
            continue
        out[name] = value
    return out


async def list_ids(req, user, list_tasks):
    """-> (the ids of the defects of the list, how many the list says it has). The list's own function is asked page after
    page with the fields that came; a defect is taken once; a page that brings nothing new ends the reading."""
    asked = plain_defaults(list_tasks)
    asked.update({k: getattr(req, k) for k in FIELDS if getattr(req, k)})
    asked.update(project_id=req.project_id, user=user, limit=PAGE)
    if req.overdue:
        asked['overdue'] = True
    ids, seen, offset, total = [], set(), 0, 0
    while len(ids) < MAX_TASKS:
        page = await list_tasks(**{**asked, 'offset': offset}) or {}
        items = page.get('items') or []
        total = int(page.get('total') or 0)
        before = len(ids)
        for item in items:
            task_id = item.get('id') if isinstance(item, dict) else None
            if task_id and task_id not in seen:
                seen.add(task_id)
                ids.append(task_id)
        offset += len(items)
        if len(ids) == before or offset >= total:
            break
    return ids[:MAX_TASKS], total


async def export_list(req, user, *, db, list_tasks, ex):
    """-> the file of the list. `list_tasks` = tasks_router.list_tasks; `ex` = the module export_router (its builders, its login rules)."""
    kind = (req.format or 'excel').lower()
    if kind not in FORMATS:
        raise HTTPException(status_code=400, detail='Invalid format. Use "excel" or "pdf".')
    role = await ex._get_project_role(user, req.project_id)
    if role != 'project_manager' and user.get('platform_role') != 'super_admin':
        raise HTTPException(status_code=403, detail='אין הרשאה לייצוא נתונים')
    project = await db.projects.find_one({'id': req.project_id, 'archived': {'$ne': True}}, {'_id': 0})
    if not project:
        raise HTTPException(status_code=404, detail='Project not found')

    ids, list_total = await list_ids(req, user, list_tasks)
    found = await db.tasks.find({'id': {'$in': ids}, 'project_id': req.project_id}, {'_id': 0}).to_list(len(ids) + 1) if ids else []
    by_id = {t.get('id'): t for t in found}
    tasks = [by_id[i] for i in ids if i in by_id]      # the defects of the list, as the database has them (the builders order the file themselves)

    user_map, company_map = await ex._build_lookup_maps(db, tasks)
    floor_map, unit_map, building_map, spare_tiles_map = await ex._build_location_maps(db, tasks)
    for t in tasks:
        t['_resolved_image_links'] = await ex._resolve_image_links(db, t)

    project_name = project.get('name', '')
    today = datetime.now(timezone.utc).strftime('%Y-%m-%d')
    ext, media = ('pdf', 'application/pdf') if kind == 'pdf' else ('xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    name = f'defects_list_{project_name}_{today}.{ext}'.replace(' ', '_').replace('/', '_')
    disposition = f"attachment; filename=\"defects_list_{today}.{ext}\"; filename*=UTF-8''{quote(name)}"

    task_count = len(tasks)
    if kind == 'pdf':
        # the head of the PDF names a building or an apartment: the place the list is narrowed to, or all the buildings
        scope, where = 'building', ALL_BUILDINGS
        if req.unit_id:
            unit = await db.units.find_one({'id': req.unit_id}, {'_id': 0}) or {}
            scope, where = 'unit', unit.get('display_label') or unit.get('unit_no', '')
        elif req.building_id:
            building = await db.buildings.find_one({'id': req.building_id}, {'_id': 0}) or {}
            where = building.get('name', '')
        data = ex._generate_pdf(tasks, project_name, where, scope, user_map, company_map, floor_map, unit_map, building_map,
                                filters_desc=clean_label(req.label))
    else:
        data = ex._generate_excel(tasks, project_name, user_map, company_map, floor_map, unit_map, building_map, spare_tiles_map)

    await ex._audit('project', req.project_id, 'data_export', user.get('id'),
                    {'format': kind, 'task_count': task_count, 'list_total': list_total, 'list': True})
    return StreamingResponse(data, media_type=media, headers={'Content-Disposition': disposition})
