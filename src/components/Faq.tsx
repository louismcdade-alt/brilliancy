import faq from "../faq.json";

/** Shared with the HTML build and FAQ structured data. */
export function Faq() {
  return (
    <section className="faq wrap" aria-label="About Brilliancy">
      {faq.map(({ id, question, answer }) => (
        <section key={id} aria-labelledby={id}>
          <h2 id={id}>{question}</h2>
          <p>{answer}</p>
        </section>
      ))}
    </section>
  );
}
