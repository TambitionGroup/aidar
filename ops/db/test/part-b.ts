// Stand-ins for the functions of part B of PA-02 that write a record of the sheet, for an open item only. Each one is made
// only where the real one is missing, so the same tests run with both. Delete this file when part B has joined. Test support only.
import type pg from "pg";

const STAND_INS: [signature: string, body: string][] = [
  [
    "life.refuse_entry(p_kind text, p_fields jsonb, p_persons uuid[])",
    "returns jsonb language sql stable as $f$ select case when p_fields ->> 'due' < '2000' then ops.issue('[\"due\"]', 'issue.out_of_range') end $f$",
  ],
  [
    "life.similar_records(p_kind text, p_fields jsonb, p_persons uuid[], p_but uuid default null)",
    "returns jsonb language sql stable as $f$ select life.similar_items(p_fields ->> 'what', p_but, p_persons) $f$",
  ],
  [
    "life.enter_record(p_kind text, p_fields jsonb, p_persons uuid[], p_link uuid, p_evidence uuid, p_receipt uuid, p_operation text)",
    `returns jsonb language plpgsql as $f$
     declare v_id uuid := p_link;
     begin
       if v_id is null then
         v_id := life.make_item(jsonb_build_object('title', p_fields -> 'what', 'due_on', p_fields -> 'due', 'remind_on', p_fields -> 'remind_on'), p_persons, p_evidence, p_receipt);
       end if;
       if p_evidence is null then perform life.item_statement(v_id); end if;
       return (select jsonb_build_object('id', o.obligation_id, 'row_version', o.row_version, 'disposition', case when p_link is null then 'entered' else 'joined' end) from life.item o where o.obligation_id = v_id);
     end $f$`,
  ],
];

export async function standIns(admin: pg.Client): Promise<void> {
  for (const [signature, body] of STAND_INS) {
    const name = signature.slice(0, signature.indexOf("("));
    const { rows } = await admin.query("select to_regproc($1) is null as missing", [name]);
    if (!rows[0].missing) continue;
    await admin.query(
      `create function ${signature} ${body.replace(" as $f$", " set search_path = pg_catalog, life, pg_temp as $f$")}`,
    );
    await admin.query(`grant execute on function ${name} to aidar_app`);
  }
}
