/** Says what is live, recorded and real on the public site. It sits in the top bar, so on a laptop it takes no extra height. */
export function PublicNote({ live }: { live: boolean }) {
  if (live) return (
    <p className="public-note" role="note">
      <b>Live copy.</b> The AI is live, so use only made-up data and photos without people. A video can take a few minutes here. Only you can see your network.
    </p>
  );
  return (
    <p className="public-note" role="note">
      <b>Public copy.</b> The AI replies were recorded earlier. The agents, signatures, trust and attacks are really running. Only you can see your network.
    </p>
  );
}
