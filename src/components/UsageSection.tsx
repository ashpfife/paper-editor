// Settings → Token usage: how many tokens each feature has used. In the app on
// your own computer that's this computer's count, with the choice to share it;
// on the website it's your account's. Whoever runs the site also sees everyone's.

import { useEffect, useState } from "react";
import { TASKS } from "../../shared/api";
import { byFeature, monthOf, nothing, plus, sentOf, totalOf, type AllUsage, type MyUsage, type UsageAsk, type UsageRow, type Used } from "../../shared/usage";
import { IS_SITE, useAccount } from "../lib/account";
import { named } from "../lib/me";

const monthsAgo = (n: number) => {
  const d = new Date();
  return monthOf(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 1)));
};
const PERIODS = [
  { id: "now", label: "This month", ask: (): UsageAsk => ({ from: monthsAgo(0), to: monthsAgo(0) }) },
  { id: "last", label: "Last month", ask: (): UsageAsk => ({ from: monthsAgo(1), to: monthsAgo(1) }) },
  { id: "year", label: "Past 12 months", ask: (): UsageAsk => ({ from: monthsAgo(11), to: monthsAgo(0) }) },
] as const;
type Period = (typeof PERIODS)[number]["id"];

const say = (n: number) => n.toLocaleString("en-US");
const money = (n: number) => (n > 0 && n < 0.01 ? "under $0.01" : `$${n.toFixed(2)}`);
const sum = (rows: UsageRow[]): Used => rows.reduce<Used>(plus, nothing());
const labelOf = (id: string) => named(TASKS.find((t) => t.id === id)?.label ?? id);

async function ask<T>(what: string, body: object): Promise<T | null> {
  try {
    const res = await fetch(`/api/usage/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Undefined while it's being fetched, null when it couldn't be. */
function useUsage<T>(what: string, period: Period): [T | null | undefined, () => void] {
  const [got, setGot] = useState<{ of: string; data: T | null }>();
  const [round, setRound] = useState(0);
  // Signing in or out on this page changes what there is to show.
  const who = useAccount()?.id;
  const of = `${what} ${period}`;
  useEffect(() => {
    let live = true;
    void ask<T>(what, PERIODS.find((p) => p.id === period)!.ask()).then((data) => live && setGot({ of: `${what} ${period}`, data }));
    return () => {
      live = false;
    };
  }, [what, period, round, who]);
  return [got?.of === of ? got.data : undefined, () => setRound((n) => n + 1)];
}

export function UsageSection() {
  const account = useAccount();
  const owner = IS_SITE && !!account?.owner;
  const [all, setAll] = useState(false);
  const [period, setPeriod] = useState<Period>("now");
  return (
    <section data-section="usage" data-testid="usage">
      <h2>Token usage</h2>
      <p className="muted">
        AI providers count what they read and write in tokens; a token is about three quarters of a word.{" "}
        {IS_SITE ? "These are the ones your account used on this website, and any your desktop app shared." : "These are the ones Inkling used on this computer."}
      </p>
      <div className="usage-pick">
        {owner && <Pick label="Whose usage" items={[{ id: "mine", label: "Mine" }, { id: "all", label: "Everyone's" }]} value={all ? "all" : "mine"} onPick={(v) => setAll(v === "all")} />}
        <Pick label="When" items={PERIODS} value={period} onPick={setPeriod} />
      </div>
      {owner && all ? <Everyone period={period} /> : <Mine period={period} />}
    </section>
  );
}

function Pick<T extends string>({ label, items, value, onPick }: { label: string; items: readonly { id: T; label: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {items.map((x) => (
        <button key={x.id} type="button" role="radio" aria-checked={x.id === value} className={`seg-item${x.id === value ? " on" : ""}`} onClick={() => onPick(x.id)} data-testid={`usage-${x.id}`}>
          {x.label}
        </button>
      ))}
    </div>
  );
}

const Failed = () => <p className="error">The counts couldn't be fetched. Check your connection, then open Settings again.</p>;

function Mine({ period }: { period: Period }) {
  const [data, again] = useUsage<MyUsage>("mine", period);
  if (data === null) return <Failed />;
  return (
    <>
      <Features rows={data?.rows} />
      {data?.share && <Sharing share={data.share} onChange={again} />}
      {IS_SITE && <p className="muted">The person who makes Inkling can see these counts for each account, to know which features get used. They can't see from them what you wrote.</p>}
    </>
  );
}

function Sharing({ share, onChange }: { share: NonNullable<MyUsage["share"]>; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="usage-share">
      <label className="settings-check">
        <input
          type="checkbox"
          checked={share.on}
          disabled={busy || !share.account}
          onChange={(e) => {
            setBusy(true);
            void ask("sharing", { on: e.target.checked }).then((r) => {
              setBusy(false);
              setFailed(!r);
              onChange();
            });
          }}
          data-testid="usage-share"
        />
        Share my token counts to help improve Inkling
      </label>
      <p className="muted">
        I make Inkling, and I'd like to see which features people use so I can make them better. This sends me how many tokens each feature used, with your account's
        name and email. It never sends your writing, your sources or your key.{" "}
        {share.account ? "Turn it off and nothing more is sent." : "It's only for people signed in, under Account. It's on when you sign in, and you can turn it off here."}
      </p>
      {failed && <p className="error">That didn't work. Try again.</p>}
    </div>
  );
}

/** Tokens by feature, the most first. */
function Features({ rows }: { rows?: UsageRow[] }) {
  if (!rows) return <p className="muted">Counting…</p>;
  const list = byFeature(rows);
  if (!list.length)
    return (
      <p className="usage-none" data-testid="usage-none">
        Nothing used in this time.
      </p>
    );
  const all = sum(list);
  const most = totalOf(list[0]);
  return (
    <>
      <table className="usage-table" data-testid="usage-features">
        <thead>
          <tr>
            <th scope="col">Feature</th>
            <th scope="col">Requests</th>
            <th scope="col">Sent</th>
            <th scope="col">Written</th>
            <th scope="col">Tokens in all</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.feature} data-feature={r.feature}>
              <th scope="row">
                {labelOf(r.feature)}
                <span className="usage-bar" aria-hidden="true">
                  <i style={{ width: `${Math.max(1, (totalOf(r) / (most || 1)) * 100)}%` }} />
                </span>
              </th>
              <td>{say(r.calls)}</td>
              <td>{say(sentOf(r))}</td>
              <td>{say(r.output)}</td>
              <td>{say(totalOf(r))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">All features</th>
            <td>{say(all.calls)}</td>
            <td>{say(sentOf(all))}</td>
            <td>{say(all.output)}</td>
            <td data-testid="usage-total">{say(totalOf(all))}</td>
          </tr>
        </tfoot>
      </table>
      <p className="muted">
        {all.cacheRead > 0 && `Of what was sent, ${say(all.cacheRead)} had been sent just before, which costs much less. `}A request that was stopped or failed may be missing, so your
        provider's own count can be a little higher.
      </p>
    </>
  );
}

/** Only for whoever runs the site: every account, and what each one uses it for. */
function Everyone({ period }: { period: Period }) {
  const [data] = useUsage<AllUsage>("all", period);
  const [who, setWho] = useState<string | null>(null);
  if (data === null) return <Failed />;
  if (!data) return <p className="muted">Counting…</p>;
  const people = data.people
    .map((p) => ({ ...p, used: sum(p.rows), app: totalOf(sum(p.rows.filter((r) => r.app))) }))
    .sort((a, b) => totalOf(b.used) - totalOf(a.used) || a.email.localeCompare(b.email));
  const every = data.people.flatMap((p) => p.rows);
  const one = people.find((p) => p.id === who);
  const line = (id: string | null, name: string, more: string, used: Used, app: number, dollars: number) => (
    <tr key={id ?? "*"} className={who === id ? "on" : undefined}>
      <th scope="row">
        <button type="button" className="own usage-who" aria-pressed={who === id} onClick={() => setWho(id)} data-testid="usage-person">
          <strong>{name}</strong>
          {more && <span className="muted">{more}</span>}
        </button>
      </th>
      <td>{say(used.calls)}</td>
      <td>{say(totalOf(used))}</td>
      <td>{say(app)}</td>
      <td>{money(dollars)}</td>
    </tr>
  );
  return (
    <div data-testid="usage-all">
      <div className="usage-people">
        <table className="usage-table">
          <thead>
            <tr>
              <th scope="col">Account</th>
              <th scope="col">Requests</th>
              <th scope="col">Tokens</th>
              <th scope="col">From the desktop app</th>
              <th scope="col">Code word's key</th>
            </tr>
          </thead>
          <tbody>
            {line(null, "Everyone", `${say(people.length)} account${people.length === 1 ? "" : "s"}`, sum(every), totalOf(sum(every.filter((r) => r.app))), data.dollars)}
            {people.map((p) => line(p.id, p.name || p.email, p.name ? p.email : "", p.used, p.app, p.dollars))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        Pick an account to see its features. The desktop app only counts here for people who are signed in and share. The last column is what they spent of the key your code word
        opens.
      </p>
      <h3 data-testid="usage-whose">{one ? `By feature: ${one.name || one.email}` : "By feature: everyone"}</h3>
      <Features rows={one ? one.rows : every} />
    </div>
  );
}
