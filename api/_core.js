// كل قواعد المنصة هنا. الصلاحيات تُفحص في الخادم فقط، والواجهة لا يُعتمد عليها.
import { createHash } from 'node:crypto';
export class Fail extends Error { constructor(status, code) { super(code); this.status = status; } }
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const id = (v) => { if (!UUID.test(v ?? '')) throw new Fail(400, 'bad_id'); return v; };
const text = (v, max, min = 0) => { const s = String(v ?? '').trim(); if (s.length < min || s.length > max) throw new Fail(400, 'bad_text'); return s; };
const int = (v, max) => { const n = Number(v || 0); if (!Number.isInteger(n) || n < 0 || n > max) throw new Fail(400, 'bad_number'); return n; };
const sha = (s) => createHash('sha256').update(s).digest('hex');
export const youtubeId = (v) => (String(v ?? '').match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})(?![\w-])/) ?? String(v ?? '').match(/^([\w-]{11})$/) ?? [])[1];
const COURSE = `c.id, c.title, c.summary, c.category, c.teacher, c.price, c.published, case when c.cover is null then null else extract(epoch from c.updated_at)::bigint::text end as cover, (select count(*)::int from lessons l where l.course_id = c.id) as lessons, (select coalesce(sum(minutes),0)::int from lessons l where l.course_id = c.id) as minutes`;

/** q(sql, params) → rows. user → { id, name, email } أو null. */
export async function run(body, { q, user, env, http = fetch, now = () => Math.floor(Date.now() / 1000) }) {
  const uid = user?.id ?? null;
  const isAdmin = async () => !!uid && (await q('select 1 from admins where user_id = $1', [uid])).length > 0;
  const signed = () => { if (!uid) throw new Fail(401, 'sign_in'); };
  const admin = async () => { signed(); if (!(await isAdmin())) throw new Fail(403, 'admins_only'); };
  const member = async () => { signed(); if (!(await q('select 1 from members where user_id = $1', [uid])).length) throw new Fail(403, 'consent'); };
  const bunny = env.BUNNY_LIBRARY_ID && env.BUNNY_API_KEY && env.BUNNY_TOKEN_KEY;
  const drop = async (kind, ref) => { // لا نحذف الفيديو إذا كان درس آخر يستخدمه
    if (kind !== 'bunny' || !bunny || (await q('select 1 from lessons where video_kind = $1 and video_ref = $2', [kind, ref])).length) return;
    await http(`https://video.bunnycdn.com/library/${env.BUNNY_LIBRARY_ID}/videos/${ref}`, { method: 'DELETE', headers: { AccessKey: env.BUNNY_API_KEY } }).catch(() => {});
  };
  switch (body?.op) {
    case 'me': {
      if (!uid) return { user: null };
      const [m] = await q('select name from members where user_id = $1', [uid]);
      return { user: { name: m?.name ?? user.name, email: user.email }, consent: !!m, admin: await isAdmin(), bunny: !!bunny };
    }
    case 'consent': signed(); if (body.agree !== true) throw new Fail(400, 'consent');
      await q('insert into members (user_id, name, email) values ($1, $2, $3) on conflict (user_id) do update set name = excluded.name, email = excluded.email', [uid, text(user.name || 'عضو', 200), user.email]); return {};
    case 'catalog': return { courses: await q(`select ${COURSE} from courses c where c.published order by c.created_at desc limit 300`, []) };
    case 'mine': signed(); return { courses: await q(`select ${COURSE}, e.status, (select count(*)::int from progress p join lessons l on l.id = p.lesson_id where l.course_id = c.id and p.user_id = $1) as done from enrollments e join courses c on c.id = e.course_id where e.user_id = $1 and c.published order by e.at desc`, [uid]) };
    case 'course': {
      const [c] = await q(`select ${COURSE}, c.about from courses c where c.id = $1`, [id(body.id)]); const a = await isAdmin();
      if (!c || (!c.published && !a)) throw new Fail(404, 'not_found');
      const [e] = uid ? await q('select status from enrollments where user_id = $1 and course_id = $2', [uid, c.id]) : [];
      const items = await q('select l.id, l.section, l.title, l.minutes, l.preview, exists (select 1 from progress p where p.lesson_id = l.id and p.user_id = $2) as done from lessons l where l.course_id = $1 order by l.position, l.id', [c.id, uid]);
      return { course: c, items, status: e?.status ?? null, open: a || e?.status === 'active' };
    }
    case 'watch': {
      const [l] = await q('select l.*, c.published from lessons l join courses c on c.id = l.course_id where l.id = $1', [id(body.id)]); const a = await isAdmin();
      if (!l || (!l.published && !a)) throw new Fail(404, 'not_found');
      if (!l.preview && !a) { signed(); const [e] = await q(`select 1 from enrollments where user_id = $1 and course_id = $2 and status = 'active'`, [uid, l.course_id]); if (!e) throw new Fail(403, 'not_enrolled'); }
      if (l.video_kind === 'youtube') return { url: `https://www.youtube-nocookie.com/embed/${l.video_ref}?rel=0` };
      if (!bunny) throw new Fail(503, 'video_off');
      const expires = now() + 4 * 3600;
      return { url: `https://iframe.mediadelivery.net/embed/${env.BUNNY_LIBRARY_ID}/${l.video_ref}?token=${sha(env.BUNNY_TOKEN_KEY + l.video_ref + expires)}&expires=${expires}&preload=true` };
    }
    case 'enroll': {
      await member(); const [c] = await q('select price from courses where id = $1 and published', [id(body.id)]); if (!c) throw new Fail(404, 'not_found');
      const [e] = await q('insert into enrollments (user_id, course_id, status) values ($1, $2, $3) on conflict (user_id, course_id) do update set status = case when enrollments.status = $4 then enrollments.status else excluded.status end returning status', [uid, body.id, c.price ? 'pending' : 'active', 'active']);
      return { status: e.status };
    }
    case 'done': {
      await member(); const [l] = await q(`select 1 from lessons l join enrollments e on e.course_id = l.course_id where l.id = $1 and e.user_id = $2 and e.status = 'active'`, [id(body.id), uid]); if (!l) throw new Fail(403, 'not_enrolled');
      if (body.done) await q('insert into progress (user_id, lesson_id) values ($1, $2) on conflict do nothing', [uid, body.id]); else await q('delete from progress where user_id = $1 and lesson_id = $2', [uid, body.id]); return {};
    }
    case 'a_courses': await admin(); return { courses: await q(`select ${COURSE}, (select count(*)::int from enrollments e where e.course_id = c.id and e.status = 'active') as students from courses c order by c.created_at desc`, []), pending: await q(`select e.user_id, e.course_id, e.at, m.name, m.email, c.title, c.price from enrollments e join members m using (user_id) join courses c on c.id = e.course_id where e.status = 'pending' order by e.at limit 200`, []) };
    case 'a_lessons': await admin(); return { items: await q('select id, section, title, minutes, preview, video_kind, video_ref from lessons where course_id = $1 order by position, id', [id(body.id)]) };
    case 'a_course': {
      await admin(); const v = [text(body.title, 140, 3), text(body.summary, 240), text(body.about, 6000), text(body.category, 80, 2), text(body.teacher, 100), int(body.price, 1000000)];
      let cover = null; if (body.cover) { cover = Buffer.from(String(body.cover), 'base64'); if (cover.length > 600000 || cover[0] !== 0xff || cover[1] !== 0xd8) throw new Fail(400, 'bad_cover'); }
      const hex = cover && cover.toString('hex');
      const [c] = body.id ? await q(`update courses set title=$1, summary=$2, about=$3, category=$4, teacher=$5, price=$6, cover=coalesce(decode($7::text,'hex'), cover), updated_at=now() where id=$8 returning id`, [...v, hex, id(body.id)])
        : await q(`insert into courses (title, summary, about, category, teacher, price, cover) values ($1,$2,$3,$4,$5,$6,decode($7::text,'hex')) returning id`, [...v, hex]);
      if (!c) throw new Fail(404, 'not_found'); return { id: c.id };
    }
    case 'a_publish': {
      await admin(); if (body.on && !(await q('select 1 from lessons where course_id = $1 limit 1', [id(body.id)])).length) throw new Fail(400, 'no_lessons');
      await q('update courses set published = $2 where id = $1', [id(body.id), !!body.on]); return {};
    }
    case 'a_course_delete': {
      await admin(); if ((await q('select 1 from enrollments where course_id = $1 limit 1', [id(body.id)])).length) throw new Fail(409, 'has_students');
      const videos = await q('select video_kind, video_ref from lessons where course_id = $1', [body.id]); await q('delete from courses where id = $1', [body.id]); for (const v of videos) await drop(v.video_kind, v.video_ref); return {};
    }
    case 'a_upload': {
      await admin(); if (!bunny) throw new Fail(503, 'video_off');
      const r = await http(`https://video.bunnycdn.com/library/${env.BUNNY_LIBRARY_ID}/videos`, { method: 'POST', headers: { AccessKey: env.BUNNY_API_KEY, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ title: text(body.title, 160, 2) }) });
      const v = r.ok && await r.json(); if (!UUID.test(v?.guid ?? '')) throw new Fail(502, 'video_service');
      const expires = now() + 86400; return { ref: v.guid, library: env.BUNNY_LIBRARY_ID, expires, signature: sha(env.BUNNY_LIBRARY_ID + env.BUNNY_API_KEY + expires + v.guid) };
    }
    case 'a_lesson': {
      await admin(); const kind = body.kind === 'bunny' ? 'bunny' : 'youtube'; const ref = kind === 'bunny' ? id(body.ref) : youtubeId(body.ref); if (!ref) throw new Fail(400, 'bad_video');
      const v = [text(body.section, 120), text(body.title, 160, 2), int(body.minutes, 1000), kind, ref, !!body.preview];
      if (body.id) {
        const [old] = await q('select video_kind, video_ref from lessons where id = $1', [id(body.id)]); if (!old) throw new Fail(404, 'not_found');
        await q('update lessons set section=$1, title=$2, minutes=$3, video_kind=$4, video_ref=$5, preview=$6 where id=$7', [...v, body.id]); await drop(old.video_kind, old.video_ref); return { id: body.id };
      }
      const [l] = await q('insert into lessons (section, title, minutes, video_kind, video_ref, preview, course_id, position) select $1,$2,$3::int,$4,$5,$6::boolean,c.id,(select coalesce(max(position),0)+1 from lessons where course_id = c.id) from courses c where c.id = $7 returning id', [...v, id(body.course)]);
      if (!l) throw new Fail(404, 'not_found'); return { id: l.id };
    }
    case 'a_lesson_delete': { await admin(); const [l] = await q('delete from lessons where id = $1 returning video_kind, video_ref', [id(body.id)]); if (l) await drop(l.video_kind, l.video_ref); return {}; }
    case 'a_order': { await admin(); const ids = Array.isArray(body.ids) ? body.ids.slice(0, 500).map(id) : []; await q('update lessons l set position = o.n from unnest($1::uuid[]) with ordinality o(id, n) where l.id = o.id and l.course_id = $2', [ids, id(body.id)]); return {}; }
    case 'a_access': {
      await admin(); if (body.on) await q(`update enrollments set status = 'active' where user_id = $1 and course_id = $2`, [id(body.user), id(body.course)]); else await q('delete from enrollments where user_id = $1 and course_id = $2', [id(body.user), id(body.course)]); return {};
    }
    case 'a_students': await admin(); return { students: await q('select e.user_id, e.status, e.at, m.name, m.email, (select count(*)::int from progress p join lessons l on l.id = p.lesson_id where p.user_id = e.user_id and l.course_id = e.course_id) as done from enrollments e join members m using (user_id) where e.course_id = $1 order by e.at desc limit 1000', [id(body.id)]) };
    default: throw new Fail(400, 'bad_op');
  }
}
export async function cover(q, v) { const [c] = await q(`select encode(cover, 'base64') as b from courses where id = $1 and cover is not null`, [id(v)]); return c ? Buffer.from(c.b, 'base64') : null; }
