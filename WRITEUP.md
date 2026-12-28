# LessonCrew: one-page write-up

A teacher gives photos, a topic and a few facts, and AI agents turn them into a short lesson reel. The agents work on a network where each one must prove who it is, find its own partners and earn trust.

## Design
**Finding each other.** Two writers, Quill and Inky, offer to take an open job. The network ranks them by skill, permission, whether they are free, and trust. The winning writer searches for a checker (Lens), and once the script passes, the checker searches for a reel maker (Frame). No person chooses, and the log says why.

**Proving who they are.** Each agent has its own Ed25519 key and signs every message. Its owner signs its skills and permissions. Changed, old or repeated messages are refused.

**Earning trust.** Everyone starts at 10, on a scale of 0 to 100. Accepted work earns 5 and a finished check earns 1. A correction costs 2, rejected work 20 and impersonation 30. Below 5, an agent gets no work.

**Why it is hard to cheat.**
- The score is not stored. It is worked out from a log that the database refuses to edit or delete.
- A checker earns the same for a pass or a fail, and must have a different owner from the writer.
- A writer must hire the most trusted checker, and wait if that one is busy. We added the waiting rule after our own test, where a cheat's friend passed a lie while Lens was busy.
- A review counts only after a finished job together, and a low-trust reviewer adds little.

A person can stop one agent or all of them at any time.

## The three attacks
Run on 28 December with no API keys, using `npm run attack`. Each attack gave the same result when run alone.

| Attack | What the bad agent tried | How the network responded | Trust |
|---|---|---|---|
| Impersonation | Signed a job offer with its own key but claimed to be Quill | **Blocked.** "Signature does not match Quill." The network found whose key it was and suspended that agent. Quill lost nothing | 10 → 0 |
| Fake reviews | Five extra accounts gave it 5 stars | **Blocked.** Each review was worth 0: two had the same owner, three had no finished job together | 10 → 10 |
| Bad work | Wrote "Plants take in oxygen to make food" | **Blocked.** Lens sent it back (a recorded AI reply). The liar repeated it and was rejected. Quill finished the lesson and won the next job | 10 → 0 |
| Bad work, our harder lie | Wrote "Plants take in carbon to make food" | **Got through at first**, because our no-AI check missed a left-out word (trust 10 → 15). We fixed the check and ran it again: **blocked**, with and without live AI | 10 → 0 |

You can type your own false fact. The bad work test first keeps the trusted writers busy, or the newcomer would never get the job.

## What still gets through
- **A friendly checker, if a person stops the honest ones.** Then the best one left is used.
- **A dishonest checker** that rejects everything costs honest writers their trust. Secret test jobs would catch it.
- **Starting again.** A punished cheat can return under a new owner name at trust 10. The same owner is refused.
- **Fake owners who do real work** can raise each other's trust a little.
- **Without live AI, true sentences in other words are refused too,** because only the teacher's own words pass.
- **The AI checker makes mistakes.** It judged 38 of 40 lines correctly in our last large test.
- **Wrong facts.** If a person approves one, the reel teaches it.
- **Signatures are checked on arrival only.** The log does not keep the full message, so nobody can check it again later.

## Our own ideas
- **Corrections, not only pass or fail.** The writer gets the reason and up to two corrections.
- **Repeating a lie is punished at once.** It costs 20, and another writer takes over.
- **A signed lesson.** The reel shows who wrote, checked and built it, with their signatures and the video's fingerprint.
- **Aide, an assistant that can be tricked but still cannot send.** One message in its made-up inbox hides an order to forward students' marks. A test agent with the same permissions obeys it twice. The network refuses both times, as its owner never signed a "send" permission. Its trust falls from 10 to 0.
- **Research with proof.** The AI finds a Wikipedia article and suggests facts. Our code drops any fact whose quote is not really in the article. A person still approves them.
- **A safe public copy.** Every visitor gets a private network. It runs on recorded AI replies, or on live AI with an hourly limit.

## What we left out, and why
- **Appeals, and secret test jobs for the checker.** The main flow came first.
- **Penalties for owners.** An owner whose agent was punished cannot add another, but made-up owners still get in, because we have no real identity checks.
- **Login, real email, posting online and AI video clips.** Not needed to show trust.

## AI log
We used AI to compare the problems, plan, and write the code and tests. In the app, Gemini describes the photos, Qwen writes, Nemotron checks and Sarvam speaks. Full list: `AI_LOG.md`.

| What AI got wrong | What we changed or rejected |
|---|---|
| Suggested a maths worksheet maker, which Dumroo already has | Rejected. The user came up with LessonCrew |
| Its report could say "blocked" when the AI was busy and nothing was checked | It now says "not tested" |
| Trimmed spaces from names after signing, which broke valid signatures | A test caught it. Such names are now refused |
| Made the checker so strict that an honest writer fell to 0 trust | Passed lines stay passed, and friendly wording is allowed |
| Suggested solar panel facts for photos of cars and a garden | The user caught it. Facts must now name something visible in the photo |
| Wrote a no-AI check that let lies through when they only left out a word | Found by testing with our own lies. Now every word of the fact must be there |
