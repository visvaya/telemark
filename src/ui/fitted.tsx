/** Text with a shorter form for a narrow screen: the long one is read out, the short one only shown there. */
export function Fitted({ long, short }: { long: string; short: string }) {
  return (
    <>
      <span className="contest-long">{long}</span>
      <span className="contest-short" aria-hidden="true">
        {short}
      </span>
    </>
  );
}
