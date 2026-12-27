/** Says what is recorded and what is real on the public site. It sits in the top bar, so on a laptop it takes no extra height. */
export function PublicNote() {
  return (
    <p className="public-note" role="note">
      <b>Public copy.</b> The AI replies were recorded earlier. The agents, signatures, trust and attacks are really running. Only you can see your network.
    </p>
  );
}
