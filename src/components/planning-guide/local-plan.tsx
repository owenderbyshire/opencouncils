import { formatDate, formatNumber } from "@/i18n/format";
import { planningGuideMessages } from "@/i18n/messages/planning-guide";
import { Rich } from "@/i18n/rich";
import { fill } from "@/lib/fill";
import type { PlaceFacts } from "@/lib/planning-pages";
import type { PlaceWords } from "@/lib/planning-places";
import type { TypedPlan } from "@/planning-guide/guidance";

const t = planningGuideMessages.en.place.plan;
const secure = (url: string | null | undefined): url is string => /^https:\/\//.test(url ?? "");

type Plan = NonNullable<NonNullable<PlaceFacts["plans"]>["own"]>["adopted"][number];

/** A plan's name in the Government's words, and the years it covers. */
function Named({ plan }: { plan: Plan }) {
  return secure(plan.url) ? (
    <a href={plan.url} rel="noopener">
      {plan.name}
    </a>
  ) : (
    plan.name
  );
}

/** What a local plan is, the one in force here and the one on the way. */
export function LocalPlan({ words, ...held }: { typed: TypedPlan | null; plans: PlaceFacts["plans"]; words: PlaceWords }) {
  return (
    <>
      <h2 className="text-h3">{fill(t.title, words)}</h2>
      <div className="mt-3 measure-62 space-y-3">
        <p>{t.lede}</p>
        <Plans words={words} {...held} />
      </div>
    </>
  );
}

/** Typed in where we have read the council's own pages, else from the Government's list. */
function Plans({ typed, plans, words }: { typed: TypedPlan | null; plans: PlaceFacts["plans"]; words: PlaceWords }) {
  if (typed)
    return (
      <>
        <p>
          <strong className="font-semibold">{t.inForce}</strong> {typed.now}
        </p>
        <p>
          <strong className="font-semibold">{t.onTheWay}</strong> {typed.coming}
        </p>
        <p>
          <a href={typed.url} rel="noopener">
            {typed.link}
          </a>
        </p>
      </>
    );
  const own = plans?.own;
  if (!plans || !own)
    return (
      <p>
        <Rich text={t.unknown} values={words} />
      </p>
    );
  const until = (plan: Plan) => (plan.until ? `, ${fill(t.until, { year: plan.until })}` : "");
  const older = own.adopted.length - 3;
  return (
    <>
      {own.adopted.length ? (
        <>
          <p>
            <strong className="font-semibold">{t.inForce}</strong>
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {own.adopted.slice(0, 3).map((plan) => (
              <li key={`${plan.name}${plan.adopted}`}>
                <Named plan={plan} />, {fill(t.adopted, { day: formatDate("en", plan.adopted!) })}
                {until(plan)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>
          <Rich text={t.none} values={words} />
        </p>
      )}
      {older > 0 ? <p>{older === 1 ? t.olderOne : fill(t.older, { n: formatNumber("en", older) })}</p> : null}
      {own.coming ? (
        <p>
          <strong className="font-semibold">{t.onTheWay}</strong> <Named plan={own.coming} />
          {until(own.coming)}.
        </p>
      ) : null}
      <p className="text-small text-ink-2">
        <Rich text={t.source} values={{ ...words, read: formatDate("en", plans.readAt.slice(0, 10)) }} links={{ page: plans.page }} />
      </p>
    </>
  );
}
