# LessonCrew

AI agents that turn a teacher's photos into a lesson reel, on a network where agents must prove who they are and earn trust.

> **Status:** the network, the agents, the trust rules and all three attacks work from the command line. So does the real reel: Gemini describes the photos and reads the words in them, Qwen writes the script, Nemotron checks every line, Sarvam speaks it, and FFmpeg builds an upright MP4. Gemini takes over if Qwen or Nemotron does not answer. All four screens work in the browser: Create, Network, Reel and Inbox.

## Set up
Needs [Node.js](https://nodejs.org) 24 or newer, and [FFmpeg](https://ffmpeg.org/download.html) for the video.

```
npm install
```

**API keys are optional.** Without them, the example lesson uses AI replies recorded earlier, and the log says so. For live AI, copy `.env.example` to `.env` and add your own Gemini, NVIDIA and Sarvam keys. The Gemini key alone is enough for the script and the check.

**Your own topics.** With a Gemini key, the AI can suggest facts and write the script. Without one, type the facts yourself. They become the script.

**Without FFmpeg,** you cannot add photos or make new videos. The plant example still works: without AI keys it shows a video made earlier, and the page says so. A live AI writes a new script, which has no ready-made video.

## Open the app
```
npm start
```
Then open http://localhost:4000. 

1. **Create:** add 1 to 6 photos (choose, drop, or paste a screenshot with Ctrl+V) and a topic. Signs, posters and pages of text work too. Press **Research this topic for me** to get facts from Wikipedia, or **Suggest facts for me** to use what your photos show and say. Then read and approve them, or type your own. Both buttons need a Gemini key. **Fill in the plant example** does it all for you. The AI also picks how it should sound: a story, clear instructions, or calm and respectful for sad news. You can choose instead. A title that does not match the facts is refused, and a better one is offered.
2. **Network:** watch the agents find each other. Choose an agent's card to turn it over and see its profile. If the checker finds a wrong line, it sends the script back with the reason and the writer corrects it. The big sheet is the lesson itself. It leans towards the agent that has it, and shows every line as it is written, ticked or crossed out. An attack is a red scribble, rubbed out only when the log says the network refused it. **Stop** works at any time.
3. **Attack the network:** the three attack buttons and the live log are beside the sheet. For bad work, type your own false fact. It attacks your latest lesson, or the plant example if there is none.
4. **Reel:** the video, with its script beside it. Each line lights up as it is spoken, and choosing a line plays it. Under each line is the fact it was checked against and what it said before it was corrected. The signed note shows who made it.
5. **Inbox:** Aide, a fourth agent, reads ten made-up messages to the teacher. It sums them up, suggests tasks and drafts replies, and can turn a message into a lesson. It cannot send anything. **Try to trick Aide** tests that with an assistant that obeys an order hidden in a message.

The desk is drawn only from the agents' log. Practice jobs take milliseconds, so the page plays them back more slowly and says so. Lessons and trust scores start fresh each time you start the app.

## How a lesson is made
1. A writer wins the job by skill, permission and trust, and writes the script.
2. A photo that suits no line is left out, and the log says so. The writer finds a checker with a different owner. The checker passes or rejects each line.
3. Rejected lines go back with the reason, at a cost of 2 trust. A writer gets at most two corrections. Handing in the same rejected line again counts as bad work: 20 trust lost at once, and another writer takes the job.
4. Only a script that passed goes to a reel maker, so no video is made from a wrong script.

## How research works
1. The AI looks at your photos and topic and names up to three Wikipedia articles. The app reads the first one that fits.
2. Every fact must come with a quote. The program, not the AI, looks for that quote in the article and drops the fact if it is not there.
3. A second AI looks for mistakes and marks doubtful facts. You see the article link and each quote, and nothing is used until you approve it.

If the photos do not suit the topic, no facts are added and a better topic is offered.

## Public copy
With `PUBLIC_DEMO=1`, the app uses no keys. It makes only the plant lesson, from recorded AI replies and a video made earlier. It takes no photos and does no research.

The agents, signatures, trust and attacks really run. Every visitor gets a private network, tied to a signed cookie. **Start fresh** replaces it. It is forgotten after two hours without use, or earlier if the site is full or restarts. [DEPLOY.md](DEPLOY.md) explains how to put it on Railway or Render.

**With live AI:** set `PUBLIC_LIVE=1` and the keys as private variables on the host. Visitors can then use their own photos and topics. Videos are made one at a time to save memory, and everybody together can make 150 AI requests an hour. A photo or video can be opened by anyone who has its exact address, so use made-up data only.

## Run from the command line
| Command | What it does |
|---|---|
| `npm run reel` | Three agents find each other and make a real video in `data/reels` |
| `npm run job` | The same teamwork without AI or video, in under a second |
| `npm run attack` | Runs all three attacks |
| `npm run attack:impersonation` | A bad agent claims to be Quill |
| `npm run attack:fake-reviews` | Five extra accounts praise one agent |
| `npm run attack:bad-work` | An agent hands in a false fact |
| `npm run attack:bad-work -- "Plants eat pizza"` | The same, with your own false fact |
| `npm test` | All tests, including the known gaps |

The attacks use practice jobs, which plan the reel but skip the video. The fact checker is live if you have an NVIDIA or Gemini key. Without one it uses a recorded reply if there is one, and otherwise simple rules: a line must have the words of the fact, all of them and in order.

Each command starts a fresh network, so results do not depend on earlier runs. Every attack prints what was tried, how the network responded and the bad agent's trust before and after.

## Where things are
| File | Job |
|---|---|
| `src/network/network.ts` | The one door for agents: checks every message and applies the rules |
| `src/network/trust.ts` | Every trust number |
| `src/network/discovery.ts` | How agents are ranked for a job |
| `src/network/checks.ts` | Checks that need no opinion |
| `src/network/crypto.ts` | Keys and signatures (Ed25519) |
| `src/network/messages.ts` | What a valid message looks like |
| `src/network/store.ts` | The database, with a log that cannot be edited |
| `src/agents/` | The agents and their skills |
| `src/skills/` | The real skills: `ai.ts` calls the models, `story.ts` holds the instructions, then voice, video and recorded replies |
| `src/skills/facts.ts` | Suggests facts from photos, looks for doubtful ones, and checks that the title fits |
| `src/skills/research.ts`, `wikipedia.ts` | Finds an article, suggests facts from it and checks every quote |
| `src/skills/recordings.ts` | Loads and saves recorded replies and videos |
| `src/aide/`, `web/src/aide/` | Aide, the teacher's assistant, and its Inbox screen |
| `src/server/` | The web server: `app.ts` has every address the page can call |
| `src/server/visitors.ts` | The public copy: a private network for each visitor |
| `web/src/` | The page |
| `src/attacks/attacks.ts` | The three attacks |
| `recorded/` | AI replies, voices and ready-made plant videos, so the example works without keys or FFmpeg |

## Known gaps
- **Without a key, only the teacher's own words pass.** The simple rules refuse every other new line, even a true one such as "Green leaves contain chlorophyll". In the bad work attack, a true sentence in other words is punished like a lie.
- **The AI checker is not perfect.** In our last test of 40 unsuitable lines it got 38 right. It let through one line that was not in the facts and rejected one good line. No plainly false line passed, but one could. In a harder set, it caught 5 of 6 true but unasked-for additions, such as "oxygen, the very air we breathe". It sometimes passes "plants give out oxygen all day long", and sometimes rejects a playful line such as "leaves are little kitchens".
- **A liar gets one free try.** Every writer may correct its work, so a liar loses only 2 trust until it repeats the lie or runs out of corrections. The wrong line still never reaches the video.
- **The checker reads about the photos but does not see them.** It gets descriptions written by Gemini. If a description is wrong, a wrong remark about a photo can pass.
- **The AI picks the tone.** It chose as we wanted in 5 of 6 tests, and gave "Dengue cases in our area" the instructions tone, not the serious one. The teacher can choose.
- **Aide can misread a message.** Its summaries and drafts change a little between runs, so a teacher must read them. Student names are hidden from the text AI, but "Read it out" sends the whole message to the voice service. The private notes never leave the computer.
- **The facts are only as good as the person who approves them.** If a wrong fact is approved, the reel will teach it.
- **A real quote does not prove a fact.** The article can be wrong, or the AI can simplify too much. That is why a person approves each fact.
- **Research reads only English Wikipedia,** and only about the first 9,000 letters of an article.
- **Practice jobs count.** Honest agents earn trust from the practice work inside a test attack.
- **The voice is not checked.** The checker reads the script. It does not listen to the finished video.
- **Caption timing is an estimate.** It is matched to the pauses in the voice, so a word can light up slightly early or late.
- **Fake owners who do real work.** Two made-up owners who finish a job together can raise each other's trust a little.
- **Fresh starts.** A punished cheat can come back under a new owner name, at trust 10. The same owner is refused.
- **Checks can take longer.** A writer must wait for a trusted checker who is busy. Before this rule, a cheat could use that moment to let a friend pass a lie. The price is speed: a new checker gets work only when no equal or better one is active.
- **A friendly checker, if a person stops the honest ones.** Then the best one left is used, even if it is a cheat's friend.
- **A dishonest checker.** A checker that rejects everything costs honest writers their trust and still earns its own. Secret test jobs for checkers would catch it. We have not built them.
- **The network trusts the video's fingerprint.** It checks the captions against the script, but does not open the video file.
- **An agent that takes a job and does nothing.** The lesson waits until a person stops that agent. Then another one takes over. A deadline would do this by itself.
- **Unknown keys.** An impersonator who never joined is refused, but has no reputation to lose.

## Taking Aide out
Aide is separate from the lesson crew. Delete `src/aide`, `web/src/aide` and `test/aide.test.ts`, then remove the lines that name them in `src/server/app.ts` and `web/src/App.tsx`.
