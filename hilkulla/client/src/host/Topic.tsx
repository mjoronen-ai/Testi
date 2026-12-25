/** Before a question: whose turn it is to choose, then the topic and the golden jumps. */
import { fi } from "../../../shared/i18n/fi.ts";
import type { HostView } from "../../../shared/protocol.ts";
import { Avatar } from "../avatar/Avatar.tsx";
import { TimeBar } from "../ui/common.tsx";

const CHOOSE_MS = 8000;
const SHOW_MS = 4000;

const nameOf = (category: string) => fi.categories[category] ?? category;

export function TopicScreen({ view, remainingMs }: { view: HostView; remainingMs: number | null }) {
  const topic = view.topic!;
  const { category, chooser } = topic;
  return (
    <div className="screen-host topic-screen">
      <header className="round-header">
        <span>{fi.common.round(topic.number, topic.total)}</span>
        {topic.double && <span className="badge">{fi.common.double}</span>}
      </header>

      {category === null ? (
        <>
          <div className="topic-chooser">
            <Avatar avatar={chooser!.avatar} pose="think" />
            <h1 className="topic-turn">{fi.topic.chooses(chooser!.name)}</h1>
          </div>
          <ul className="topic-options">
            {topic.options.map((option) => (
              <li key={option}>{nameOf(option)}</li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="topic-label">{chooser ? fi.topic.chosenBy(chooser.name) : fi.topic.drawn}</p>
          <h1 className="topic-name">{nameOf(category)}</h1>
          {topic.double ? (
            <p className="topic-offer">{fi.topic.goldenDouble}</p>
          ) : (
            <>
              <p className="topic-offer">{fi.topic.goldenOffer}</p>
              <p className={`topic-golden ${topic.golden > 0 ? "some" : ""}`}>
                <span aria-hidden="true">★ </span>
                {topic.golden > 0 ? fi.topic.goldenCount(topic.golden) : fi.topic.goldenNone}
              </p>
              {topic.lastChance && <p className="topic-last">{fi.topic.lastChance}</p>}
            </>
          )}
        </>
      )}

      <TimeBar remainingMs={remainingMs ?? 0} totalMs={category === null ? CHOOSE_MS : SHOW_MS} />
    </div>
  );
}
