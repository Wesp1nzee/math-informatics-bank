import { Plus } from "lucide-react";
import { FAQ_ITEMS } from "@/features/tutor-leads/content";

export function Faq() {
  return (
    <section id="faq" className="faq reveal">
      <h2>Вопросы и ответы</h2>
      <div>
        {FAQ_ITEMS.map((item) => (
          <details key={item.question}>
            <summary>
              {item.question}
              <Plus />
            </summary>
            <p>{item.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
