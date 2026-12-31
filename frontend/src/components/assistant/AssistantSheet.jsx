import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { projectService, projectCompanyService } from '../../services/api';
import { answer, examples, teach, MAX_TEXT } from '../../utils/assistantGo';
import { FIELD_HINT, offered } from '../../utils/assistantHelp';
import { draftOf, amend } from '../../utils/assistantDraft';
import { saveDefectDraft } from '../../utils/defectDraft';
import { learnedText, usedText } from '../../utils/assistantAsk';
import { readNotebook, keepLesson, dropLessons } from '../../utils/assistantNotebook';
import { mayAsk, worthAsking, byModel } from '../../utils/assistantModel';
import { asksFirst, sureOf, waitOf, placeToGo, replaces, ownAfterWrong } from '../../utils/assistantFirst';
import { byReading, namesOf, rejectReading, wasRejected, AGAIN } from '../../utils/assistantReading';
import { draftByReading } from '../../utils/assistantDefectReading';
import { understand } from '../../services/assistantUnderstandService';
import { readFixes, keepFix, fixOf, askPage, wrongQuestion, byFix, NONE, TEXT as FIX } from '../../utils/assistantFix';
import { companiesOf } from '../../utils/taskCompany';
import { contractorsOf } from '../../utils/assistantPeople';
import AssistantReply from './AssistantReply';
import AssistantThinking from './AssistantThinking';
import AssistantVoiceField, { FIELD_ROOM } from './AssistantVoiceField';
import { useDictation } from './useDictation';
import { useAssistantConsent } from './useAssistantAccess';
import AssistantConsent from './AssistantConsent';
import AssistantBriefLine from './AssistantBriefLine';
import { isWaitingReading, waitingAnswer } from '../../utils/assistantWaiting';
import { readBrief } from '../../services/assistantBriefService';
import { tidy } from '../../utils/assistantBrief';
import { tidyMemory, keptAnswer, recallAnswer } from '../../utils/assistantMemory';
import { noteOf } from '../../utils/assistantNoteReading';
import { aboutAnswer, forgetAnswer, forgottenAnswer, keptLine } from '../../utils/assistantRecall';
import { askedOf } from '../../utils/assistantRecallReading';
import { toldOf, toldNote } from '../../utils/assistantToldReading';
import { usedOf, usedNote } from '../../utils/assistantUsedReading';
import { asksBuilding, pressedByReading, withKnown, keepLeaned } from '../../utils/assistantOwnPlace';
import { missAfter, wrongMiss, forUser, stageMiss } from '../../utils/assistantMiss';
import { qcRequest, qcAnswer } from '../../utils/assistantQc';
import { readStages } from '../../services/assistantQcService';
import { markRequest } from '../../utils/assistantQcMark';
import { markEnd } from '../../services/assistantQcMarkService';
import { ownFor, refuseOwn, ownRefused, afterOwn } from '../../utils/assistantWrongOwn';
import { assistantMissService } from '../../services/assistantMissService';
import { readMemory, keepLine, forgetLine } from '../../services/assistantMemoryService';
import VIOLA from './violaPicture';

// Viola's window: one field. The manager writes where he wants to go, and she takes him there.
// #659: or he speaks to her — the microphone in her field (AssistantVoiceField.jsx, useDictation.js), in a browser that can listen: the words go into the
// field as they are heard, and when he stops she answers them, as if "המשך" was pressed. Speaking creates nothing by itself: her answer is what it is
// for a typed sentence. Where she cannot listen (an iPhone's browser; a version of the store app from before #660) there is no button, and nothing is said
// about speaking (#666): the line about the keyboard's microphone is gone.
// #684b: there is no line under her title. It listed three things she does — and Zahi, 27.12: "זה כבר לא מה שהיא עושה, היא בעצם עושה הכל, ממש
// עוזרת אישית". Her title asks, her field answers, and what she can do is one press away ("מה את יודעת לעשות?"). The two lines of the consent text
// stay, so her window has a description only while that text is open: without one the window says so itself (aria-describedby is taken off).
// #666: an example of hers that is pressed — under her field, or in her answer about what she can do — is answered at once, as if it was written and
// "המשך" was pressed. Her own rules answer it: the model is never asked about a sentence she offered herself.
// Going to a page happens at once (nothing is created). When she could not place a word she asks what it is, and what she is told she remembers
// (her notebook, assistantNotebook.js); what she cannot do yet she says.
// She is told which page is open (its address): on the list of the project's defects, what is said goes on top of the filter that list already shows.
// When her own rules did not understand, the AI model is asked which page was meant (assistantModel.js) — for the users it is turned on for; with no answer she goes on by herself.
// While the model is asked she shows that she is thinking (AssistantThinking.jsx), in the place where her answer will come.
// Her message about a page the model named has the button "לא נכון". It is a correction (assistantFix.js): the model is never asked about that sentence again, the
// window opens again on it (`wrong`, from AssistantButton), she asks which page was meant — and the next time she goes there by herself.
// She knows the companies of the project (#646): they are asked for when her window opens, next to its structure, so that a company named in a sentence — by its
// name, or by the name of its contact — is understood: "הליקויים הפתוחים של אלקטרה". The list stays in her own rules: it is not sent anywhere, and it is not kept on the device.
// A manager the super admin chose for her (the switches on "נבחרים") reads once, in the place of her field, what goes to the model and what does not
// (AssistantConsent.jsx); a sentence of his goes to the model only after he agreed — the server itself refuses without it. Without his consent she works
// with her fixed rules alone. The line "פרטיות ו-AI" under her button opens that text again. For the super admins nothing of this is shown.
// The button of her message — "לא נכון", "ביטול" — is pressed with a thumb, on site: 44 px high, as every button of hers (the app's messages give theirs 24 px).
// It is the message's own style for that one button (sonner's actionButtonStyle): no CSS is added, and no other message of the app changes.
const PRESS = { height: 44, minWidth: 64, padding: '0 14px', fontSize: 14, borderRadius: 10 };
const COMPANIES_WAIT_MS = 4000;   // a sentence that was sent does not wait longer than this for the companies: without them she works as she did before
const isTouch = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
const within = (promise, ms, otherwise) => Promise.race([promise, new Promise((done) => { setTimeout(() => done(otherwise), ms); })]);

const AssistantSheet = ({ projectId, onClose, onGo, onWrong, wrong, brief }) => {
  const { pathname, search } = useLocation();
  const here = { pathname, search };
  const { user } = useAuth();
  const userId = user ? user.id : null;
  const frame = useRef(null);
  const field = useRef(null);
  const loading = useRef(null);
  const [structure, setStructure] = useState(undefined);   // undefined = still loading; null = could not be loaded
  const [text, setText] = useState(wrong || '');
  const [reply, setReply] = useState(null);
  const [busy, setBusy] = useState(!!wrong);         // … and after "לא נכון": until her question is on the screen
  const [thinking, setThinking] = useState(false);   // the model is being asked
  const [typing, setTyping] = useState(false);       // #679: on a phone, while her field is touched (the keyboard is open): her brief steps aside
  const [learned, setLearned] = useState(() => readNotebook(userId, projectId));   // what she was taught before
  const taught = useRef([]);                                                        // what she was taught just now, while this sentence was open
  const fixed = useRef(null);                                                       // the sentence she was told a page for just now, in her question about a correction
  const consent = useAssistantConsent();                                            // a chosen manager: his consent to the model (nothing for a super admin)
  const asked = useRef(null);                                                       // the project as she knew it when she answered the sentence that is open: her question is answered with the same
  // #659: what is heard goes into the field as a typed sentence would; when listening ends with words, they are sent
  const voice = useDictation({ max: MAX_TEXT, onWords: (words) => { setText(words); setReply(null); fixed.current = null; }, onDone: (words) => { setText(words); send(words); } });

  // the buildings, floors and apartments of the project — the same request the project page makes (and caches) — and its companies
  // (the request of the new-defect window, cached too): `companies` of the structure is null until they come.
  // A sentence that is sent before they came waits for them, but no longer than COMPANIES_WAIT_MS: a project whose companies did not come is a project
  // with none, for that sentence. When they come later she knows them from then on.
  useEffect(() => {
    let alive = true;
    const hierarchy = projectService.getHierarchy(projectId).then((data) => data || null, () => null);
    const companies = projectCompanyService.list(projectId).then(companiesOf, () => []);
    // #673: and its registered contractors, each with his company (the request of the new-defect form) — for a new defect: who it will be assigned to.
    // Of every contractor only an id, a name and the id of his company are kept (assistantPeople.contractorsOf); they are not sent anywhere and not kept on
    // the device. null = they did not come: she then says nothing about people.
    const people = projectService.getMemberships(projectId).then(contractorsOf, () => null);
    const withCompanies = ([list, contractors]) => hierarchy.then((data) => (data ? { ...data, companies: list, contractors } : null));
    loading.current = () => Promise.all([within(companies, COMPANIES_WAIT_MS, null), within(people, COMPANIES_WAIT_MS, null)]).then(withCompanies);
    withCompanies([null, null]).then((data) => { if (alive) setStructure((now) => (now === undefined ? data : now)); });
    Promise.all([companies, people]).then(withCompanies).then((data) => { if (alive) setStructure(data); });
    return () => { alive = false; };
  }, [projectId]);

  // "לא נכון" was pressed: the window has just opened again with that sentence. She asks what was meant — her own question, never the model again.
  useEffect(() => {
    if (!wrong) return undefined;
    let alive = true;
    // what was wrong was her reading of the whole sentence (#648): there is no one page to ask about — she asks for the sentence in other words
    const read = wasRejected(wrong);
    loading.current().then((known) => {
      if (!alive) return;
      asked.current = known; setBusy(false);
      // her own question which building (she had pressed its button by her notebook, and that was wrong): now the person answers it. Her answer is read
      // as on a page where nothing is open: the place she has just opened wrongly is not a filter to read the sentence on top of.
      const plain = answer(wrong, known, projectId, learned, null), mine = draftOf(plain, projectId, known, wrong) || plain;
      // the place that was wrong was one of her own rules (assistantWrongOwn.js): she asks to which page, and does not offer that place again
      if (ownRefused(wrong)) { show(afterOwn(plain)); return; }
      // the AI reads first (assistantFirst.js): when her own rules have an answer of their own to that sentence, she offers it
      show(asksBuilding(mine) ? mine : ownAfterWrong(plain, mine) || (read ? { kind: 'say', head: FIX.sorry, text: AGAIN } : wrongQuestion(answer(wrong, known, projectId, learned, here))));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);   // once, when the window opens

  // The window always sits inside the part of the screen that is really visible — above the keyboard when it is open
  // (the same way the photo editor does it: the frame follows the visual viewport).
  const fit = useCallback(() => {
    const el = frame.current, vv = window.visualViewport;
    if (!el || !vv) return;
    el.style.height = vv.height + 'px';
    el.style.transform = 'translateY(' + vv.offsetTop + 'px)';
  }, []);
  const setFrame = useCallback((el) => { frame.current = el; fit(); }, [fit]);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); };
  }, [fit]);

  // the oversight (utils/assistantMiss.js): a miss is reported once, by itself — of a regular user only its kind leaves the device, unless his consent
  // says that a sentence she failed on is kept (consent.keeps: utils/assistantKeeps.js)
  const tell = (miss) => assistantMissService.report(forUser(miss, user, consent.keeps));

  // She goes, and says where she went — when the page is on the screen (#641: onGo is useArrival's). When she has just been taught, or leaned on something she was taught before, she says that too —
  // with one button that makes her forget it (a wrong lesson must never be a trap). The same for the page of a sentence she was corrected on, when she was told it just now (`fixed`).
  // A page the AI model named (a.model = the sentence), or one she went to by a correction (a.fix), comes with "לא נכון": she stops guessing that sentence at once,
  // and her window opens on it again — she asks which page was meant.
  // `sentence`: the sentence she goes for (nothing when one of her buttons was pressed). A place of her own rules comes with "לא נכון" too (assistantWrongOwn.js).
  const go = (a, sentence) => {
    if (a.kind === 'draft') saveDefectDraft(a.draft);   // #655: "הכן את הליקוי" was pressed — the fields wait for the new-defect form of that apartment
    const fresh = taught.current; taught.current = [];
    const now = fixed.current; fixed.current = null;
    const phrases = fresh.length ? fresh.map((l) => l.phrase) : (a.used || []);
    const said = fresh.length ? learnedText(fresh, structure && Array.isArray(structure.buildings) ? structure.buildings : []) : usedText(a.used);
    const description = [a.note, said || (now ? FIX.kept : null)].filter(Boolean).join('. ');
    onClose();
    const guessed = !fresh.length && !now ? a.model || a.fix || null : null;
    if (guessed) { onGo(a.url, a.where, 'פתחתי את ' + a.where, { description, duration: 8000, actionButtonStyle: PRESS, action: { label: 'לא נכון', onClick: () => { keepFix(userId, guessed, NONE); if (a.read) rejectReading(guessed); tell(wrongMiss(guessed, a)); onWrong(guessed); } } }); return; }
    const own = ownFor(a, sentence, guessed, phrases.length > 0 || !!now);
    if (own) { onGo(a.url, a.where, 'פתחתי את ' + a.where, { description, duration: 6000, actionButtonStyle: PRESS, action: { label: 'לא נכון', onClick: () => { refuseOwn(own); tell(wrongMiss(own, a)); onWrong(own); } } }); return; }
    if (!phrases.length && !now) { onGo(a.url, a.where, 'פתחתי את ' + a.where, description ? { description } : undefined); return; }
    const fromNow = fresh.length > 0 || !!now;   // taught, or told a page, a moment ago: "ביטול"; something from before: "לא נכון"
    onGo(a.url, a.where, 'פתחתי את ' + a.where, { description, duration: fromNow ? 9000 : 6000, actionButtonStyle: PRESS, action: { label: fromNow ? 'ביטול' : 'לא נכון', onClick: () => { if (phrases.length) dropLessons(userId, projectId, phrases); if (now) keepFix(userId, now, NONE); if (!fromNow && sentence) tell(wrongMiss(sentence, a)); toast('שכחתי. בפעם הבאה אשאל שוב.'); } } });
  };
  // an answer with buttons has to be seen whole: the keyboard closes
  const show = (a) => { setReply(a); if ((a.kind === 'ask' || a.kind === 'pick' || a.kind === 'mark' || a.kind === 'help' || a.kind === 'draft' || a.kind === 'brief' || a.kind === 'memory') && frame.current) frame.current.focus(); };
  const act = (a, sentence) => (a.kind === 'go' ? go(a, sentence) : show(a));   // what her notebook answered may be a place to go, where her own answer was a question
  // #683: "מה מחכה לי?" — as her rules read it, or as the model did. The lines of her brief are read now, and they are her answer; when the server
  // does not answer, the lines her window opened with stand in for them.
  const waiting = async (said) => {
    const now = await readBrief(projectId);
    if (!field.current) return;                                            // her window was closed meanwhile: nothing happens
    setBusy(false);
    if (field.current.value.trim() !== said) return;                       // the sentence was changed meanwhile: the answer to the old one is dropped
    show(waitingAnswer(now ? tidy(now, projectId) : brief && Array.isArray(brief.rows) && brief.rows.length ? brief.rows : null));
  };
  // Execution control (assistantQc.js): the stages are the project's own, so they are read now — and she opens the stage that was said, of the apartment or
  // of the floor. Her own rules read these sentences and the name of the stage is matched here, on the device: the model is not asked about them.
  // A sentence that also says "תקין" or "לא תקין" (assistantQcMark.js): she reads the items of that stage and prepares the mark; it is written only after the
  // person approves it on her card (AssistantQcMark.jsx).
  const stage = async (said, request) => { setThinking(true); const stages = await readStages(projectId); if (!field.current) return; const first = qcAnswer(request, stages, projectId); const end = request.mark ? await markEnd(request, first) : first; if (!field.current) return; setThinking(false); if (!settled(said)) return; if (end.unknown) tell(stageMiss(said)); act(end, said); };
  // Her notebook of the user (her memory, step 1; assistantMemory.js): "מה את זוכרת?" reads his lines from the server, and they are her answer;
  // "תזכרי ש…" sends the line there, and her answer is the notebook with the new line first. A line that was deleted: the lines that are left.
  // Her own rules read these sentences, so the model is not asked — and nothing of the notebook is sent to it.
  const settled = (said) => { if (!field.current) return false; setBusy(false); return field.current.value.trim() === said; };   // false: her window was closed, or the sentence was changed, meanwhile
  // Step 3 (assistantRecall.js): "מה את זוכרת על הטיח?" — only the lines that touch it, found here on the device; "תשכחי את זה" / "תשכחי ש…" — the line
  // is shown with its question open, and only "מחק" deletes it. `justKept` = the line she wrote in this opening of her window: "את זה" is that line.
  const justKept = useRef(null);
  const recall = async (said, about) => { const got = await readMemory(); if (settled(said)) show(about ? aboutAnswer(tidyMemory(got), about) : recallAnswer(tidyMemory(got))); };
  const remember = async (said, note) => { const got = note.text ? await keepLine(note.text, projectId) : null; if (settled(said)) { const a = keptAnswer(note, got); justKept.current = keptLine(a, note); show(a); } };
  const losing = async (said, lost) => { const got = await readMemory(); if (settled(said)) show(forgetAnswer(tidyMemory(got), lost, justKept.current)); };
  const forget = async (id) => { const left = tidyMemory(await forgetLine(id)); if (left && field.current) { if (justKept.current === id) justKept.current = null; show(forgottenAnswer(left)); } return !!left; };
  const send = async (heard, own) => {   // own (#666): an example of hers that was pressed
    if (typeof heard !== 'string' && voice.listening) return;   // #659: while she listens, what is heard is sent when listening ends — not by "המשך" or Enter
    const said = (typeof heard === 'string' ? heard : text).trim();
    if (!said || busy) return;
    setBusy(true);
    const known = structure === null || (structure && structure.companies) ? structure : await loading.current();
    asked.current = known;
    const a = answer(said, known, projectId, learned, here);
    if (a.kind === 'waiting') { waiting(said); return; }   // #683: "מה מחכה לי?" — her own rules read it, so the model is not asked
    if (a.kind === 'recall') { recall(said, a.about); return; }     // her notebook of the user: "מה את זוכרת?", "מה את זוכרת על הטיח?"
    if (a.kind === 'forget') { losing(said, a.lost); return; }      // … "תשכחי את זה", "תשכחי ש…"
    if (a.kind === 'remember') { remember(said, a.note); return; }   // … and "תזכרי ש…"
    const qc = a.kind === 'help' ? null : markRequest(said, known, learned) || qcRequest(said, known, learned);   // execution control: the stage that was said, of an apartment or of a floor — and a mark, when one was said
    if (qc) { stage(said, qc); return; }
    // #655: her rules read a new defect — what she understood of it, for the person to approve (assistantDraft.js); null for every other answer
    const made = draftOf(a, projectId, known, said);
    // she was corrected on this very sentence: the model is not asked again. She goes to the page she was told; as long as she was not told one, she asks the person.
    // her question which building ("דירה 7 יש בכמה בניינים"): her notebook may hold the answer, so the model is asked before the person is — for whoever's
    // lines go with a sentence (the super admins, for now). A sentence she was corrected on is never sent again, as always.
    const which = !own && mayAsk(user) && asksBuilding(made || a);
    // the AI reads first (assistantFirst.js): the model is asked also about a sentence her own rules understood — a place she would go to, a draft they are sure of
    const usual = asksFirst(a);
    const fix = usual || which ? fixOf(readFixes(userId), said) : null;
    if (fix) { const page = byFix(a, fix, projectId); setBusy(false); if (page) go({ ...page, fix: said }); else act(worthAsking(a) ? askPage(a) : made || a, said); return; }
    let to = null, reading = null, quiet = null;   // quiet: the model was asked and gave no answer — how it failed (the oversight)
    if (!own && (mayAsk(user) || consent.ask) && (usual || which)) {
      setThinking(true);
      const got = await understand(said, namesOf(known), consent.ask, projectId, !usual, waitOf(a, made));   // #651: the names of the project's buildings go with the sentence
      if (!field.current) return;                                            // her window was closed meanwhile: nothing happens
      setThinking(false);
      if (field.current.value.trim() !== said) { setBusy(false); return; }   // the sentence was changed meanwhile: the answer to the old one is dropped
      reading = got && got.reading;
      quiet = got && got.failed ? got : null;
      // asked only for her question which building: her own answer stays, and at most its button is pressed (assistantOwnPlace.js) — nothing else of the reading is used
      if (!usual) { setBusy(false); const end = withKnown(made || a, reading, known, said); tell(missAfter(said, quiet, end)); act(end, said); return; }
      // the AI reads first: what her own rules are sure of gives way only to a place or to a draft — never to her brief, to a note or to her notebook
      const aside = sureOf(a, made) ? null : got && got.reading;
      if (isWaitingReading(aside)) { waiting(said); return; }   // #683: the model read the sentence as "מה מחכה לי?"
      const noted = noteOf(aside, said);   // her memory, step 2: the model read the sentence as a thing he tells her — she writes it by herself
      if (noted) { remember(said, noted); return; }
      const mem = askedOf(aside, said);    // her memory, step 3: the model read another wording of "מה את זוכרת על…?" or of "תשכחי…" — she goes on as after her own rules
      if (mem) { if (mem.kind === 'recall') recall(said, mem.about); else losing(said, mem.lost); return; }
      // #674b: the model read a new defect -> her own rules make the draft of it (assistantDefectReading.js); nothing for any other reading
      const drafted = draftByReading(a, made, got && got.reading, said, (hers) => answer(hers, known, projectId, learned, here), known, projectId);
      if (replaces(a, drafted)) { setBusy(false); act(withKnown(drafted, reading, known, said), said); return; }
      // the reading, said in her own words, ends in her question which building — and her notebook answers it (assistantOwnPlace.js)
      const mine = pressedByReading(reading, said, (hers) => answer(hers, known, projectId, learned, here), known);
      if (mine) { setBusy(false); act(mine, said); return; }
      // #648: the model read the whole sentence -> the same sentence in her own words, and her own rules read that one (assistantReading.js)
      const read = byReading(a, got && got.reading, said, (hers) => answer(hers, known, projectId, learned, here), known, projectId, here);
      if (read && read.show) { setBusy(false); setText(read.said); show(read.show); return; }
      const page = read ? read.go : byModel(a, got && got.page, projectId);
      // a place that says nothing more than her rules read in the sentence itself (her answer with no page open): her own, as she goes by herself
      to = placeToGo(a, page && { ...page, model: said, read: !!read }, answer(said, known, projectId, learned, null));
      // her memory: a thing that was told inside the request (assistantToldReading.js) — she writes it as she writes a note, and her message about the place says so
      const told = to ? toldOf(aside, said) : null;
      if (told) { const kept = await keepLine(told.text, projectId); if (!settled(said)) return; to.note = [to.note, toldNote(told, kept)].filter(Boolean).join('. '); }
      const used = to && to.model ? usedOf(got && got.reading) : null;   // she uses what she knows (at a place of her own nothing was leaned on): the line of her notebook the answer leaned on is said with the place she opens
      if (used) to.note = [to.note, usedNote(used)].filter(Boolean).join('. ');
    }
    setBusy(false);
    const end = to || (a.kind === 'go' ? a : withKnown(made || a, reading, known, said));
    tell(missAfter(said, quiet, end));   // the oversight: nobody understood, or the model gave no answer and she went on by her own rules
    if (to) go(to, said); else act(end, said);
  };
  // the manager answered her question: she learns from it (when what he said can be a lesson), and goes on — to the page, or to her next question
  const answered = (choice) => {
    const said = text.trim();
    const t = teach(said, asked.current || structure || null, projectId, learned, reply, choice, here);
    if (t.lesson) { taught.current.push(t.lesson); setLearned(t.learned); keepLesson(userId, projectId, t.lesson); }
    // her question about a sentence she was corrected on: the page that was pointed at is remembered for that sentence — unless it became a lesson of her notebook, which says the same
    const page = reply.fixing && !t.lesson && choice.kind === 'page' ? choice.key : null;
    if (page) { keepFix(userId, said, page); fixed.current = said; }
    if (t.next.kind === 'go') go(t.next); else show(draftOf(t.next, projectId, asked.current || structure || null, said) || t.next);   // #655: with what she was just told, the sentence is a new defect
  };
  // #655: one row of her draft was fixed — that row changes, the others stay (assistantDraft.amend); a change she cannot make comes back as its reason
  const fix = (change) => { const next = amend(reply, change, asked.current || structure || null, projectId); if (next && !next.error) setReply(keepLeaned(reply, next)); return next; };
  // #666: an example that is pressed is answered at once — by her own rules alone (`own`). While she answers, or listens, a press does nothing.
  const runExample = (sentence) => { if (busy || voice.listening) return; setText(sentence); setReply(null); fixed.current = null; send(sentence, true); };
  // "ביטול" on her draft of a new defect: the sentence goes back into her field, to be changed and sent again
  const backToField = (sentence) => { setText(sentence); setReply(null); fixed.current = null; if (field.current) field.current.focus(); };
  // on a phone the keyboard should open only when the field is touched; with a mouse the field is ready at once
  const firstFocus = (e) => {
    const touch = isTouch();
    if (!touch && field.current) { e.preventDefault(); field.current.focus(); }
    else if (frame.current) { e.preventDefault(); frame.current.focus(); }
  };

  const tries = examples(structure, projectId, here);
  const asking = !!reply && (reply.kind === 'ask' || reply.kind === 'pick' || reply.kind === 'draft');   // her question is open: the answer is one of her buttons (or a new sentence)
  return (
    <Dialog.Root open onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/50" />
        <Dialog.Content
          ref={setFrame}
          data-assistant-window
          {...(consent.open ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={firstFocus}
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
          className="fixed inset-x-0 top-0 z-50 flex h-full flex-col justify-end outline-none"
        >
          <div className="relative mx-auto w-full max-w-md max-h-full overflow-y-auto rounded-t-2xl bg-white shadow-2xl" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
            <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-slate-300" aria-hidden="true" />
            <Dialog.Close asChild>
              <button type="button" aria-label="סגירה" className="absolute left-1 top-1 flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>

            <div className="flex items-end gap-3 border-b border-slate-200 px-4 pt-2">
              <img src={VIOLA} alt="" draggable={false} className="block shrink-0" style={{ width: 104 }} />
              <div className="min-w-0 flex-1 self-center pb-3">
                <p className="pl-9 text-xs text-slate-500"><span className="font-bold text-amber-600">ויולה</span> · העוזרת האישית שלך</p>
                <Dialog.Title className="mt-0.5 text-2xl font-bold text-slate-900">{consent.open ? (consent.agreed ? 'פרטיות ו-AI' : 'לפני שמתחילים') : 'במה אפשר לעזור?'}</Dialog.Title>
                {consent.open && <Dialog.Description className="mt-1 text-sm leading-snug text-slate-600">{consent.agreed ? 'מה נשלח למודל, מה נשמר, ואיך מבטלים.' : 'פעם אחת, לפני השימוש הראשון.'}</Dialog.Description>}
              </div>
            </div>

            {consent.open && <AssistantConsent consent={consent} />}
            <div className="space-y-3 px-4 pb-4 pt-4" hidden={consent.open}>
              <div>
                <AssistantVoiceField voice={voice} busy={busy}>
                  <textarea
                    ref={field}
                    rows={2}
                    maxLength={MAX_TEXT}
                    value={text}
                    onChange={(e) => { setText(e.target.value); setReply(null); fixed.current = null; }}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                    onFocus={() => setTyping(isTouch())}
                    onBlur={() => setTyping(false)}
                    enterKeyHint="go"
                    aria-label="במה אפשר לעזור?"
                    placeholder={FIELD_HINT}
                    className="block w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200"
                    style={voice.engine ? FIELD_ROOM : undefined}
                  />
                </AssistantVoiceField>
              </div>
              {/* #679, #684: her opening brief — what is relevant now for the user — folded into one line under her field, until he writes, speaks, or she answers */}
              {!text && !reply && !busy && !thinking && !typing && !voice.listening && <AssistantBriefLine brief={brief} onOpen={() => show(waitingAnswer(brief.rows))} />}

              {thinking ? <AssistantThinking /> : reply && <AssistantReply reply={reply} onGo={go} onAnswer={answered} onTry={runExample} onBack={backToField} onShow={show} onFix={fix} onForget={forget} structure={asked.current || structure || null} />}

              {!asking && (
                <>
                  <div hidden={!!reply && reply.kind === 'help'}>
                    <p className="mb-1.5 text-xs text-slate-500">דוגמאות למה שאפשר לבקש:</p>
                    <div className="flex flex-wrap gap-2">
                      {offered(tries).map((sentence) => (   // 665, 684: one sentence of the project, and the question about what she can do
                        <button key={sentence} type="button" onClick={() => runExample(sentence)} disabled={busy || voice.listening} className="min-h-[44px] rounded-full border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50">
                          {sentence}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={send}
                    disabled={!text.trim() || busy || voice.listening}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-base font-semibold text-white hover:bg-amber-600 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2"
                  >
                    {busy && !thinking && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    המשך
                  </button>
                </>
              )}
              {consent.offered && <button type="button" onClick={consent.show} className="mx-auto flex min-h-[44px] items-center px-3 text-xs text-slate-500 underline">פרטיות ו-AI</button>}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

export default AssistantSheet;
