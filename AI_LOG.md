# AI log

Kept as we work. Only things that really happened go in here.

## What we used AI for
| When | Used for |
|---|---|
| 27 Dec | Comparing the three problem statements and listing 20 possible tasks |
| 27 Dec | Looking at design references, voice services and free hosting |
| 27 Dec | Reviewing the LessonCrew idea and writing the build plan |
| 27 Dec | Writing the network, agents, attacks and tests (stage 1) |
| 27 Dec | Writing the reel maker: script, voice, video and AI fact check (stage 2) |
| 28 Dec | Twelve AI helpers at once: Wikipedia research, the public copy, drafts of the documents, and four that only tested and reviewed |
| 27 Dec | Writing the web server and the three screens (stage 3) |
| 27 Dec | Comparing three AI models on the same photos, and building the story style and the correction loop |
| When asked | Qwen suggests key facts and Nemotron marks doubtful ones. A person must approve them |
| Every live run | Gemini describes the photos, Qwen writes the story, Nemotron checks it, Sarvam makes the voice |

## What AI got wrong, and what we changed or rejected
| What AI said | What was wrong | What we did |
|---|---|---|
| Recommended a maths worksheet as the task | Dumroo's own Content AI already makes worksheets. AI had not checked their product site | Rejected. The user came up with LessonCrew instead |
| Said the project should run on a laptop only, with no live site | It only considered Vercel. Other free hosts can run FFmpeg | Added a public link to the plan after the user questioned it |
| Planned for photos only | A short video clip is possible | Added as an extra after the user questioned it |
| Wrote a bad work attack that ran only once per network | On a second run the honest agents had more trust, so the liar never got the job. A test caught it | Every trusted writer is now given real work first |
| Trimmed spaces from agent names after they were signed | The signed text changed, so a valid signature failed. A test caught it | Names with extra spaces are refused instead |
| Chose a bigger Gemini model for the script | It took 36 seconds to answer "OK", then was overloaded | A lighter model goes first. It got the test lines right |
| Told Gemini to stay close to the facts | It copied them word for word, so the reel was dull | Rewrote the instructions, then again when it kept adding claims like "grow big and strong" |
| Loosened the fact checker so it allows friendly openers | It then let "oxygen for us to breathe" through | Tightened that rule and tested 24 lines. All 24 were right, twice |
| Put captions in a big grey box | It covered the photo and did not follow the voice. The user asked for better | Three or four words at a time, with the spoken word lit up |
| Gemini wrote that oxygen is "for us to breathe" | True, but not in the teacher's facts. Our own checker agent rejected it | Writers now check their lines and fall back to the teacher's words |
| Added photos in the order they finished uploading | They appeared in the wrong order. Found by trying it in a browser | They now keep the order they were chosen in |
| Built a page that looked like a video maker and hid the script | The user asked where the script was, and why they had to type facts | Made the agent map the main screen, showed the script, and added suggested facts |
| The bad work report could say "blocked" when the AI was busy and nothing was checked | That would have been a false claim | It now says "not tested" |
| Suggested facts about solar panels for photos of cars and a garden | True, but nothing to do with the photos. The user caught it | Each fact must now name something visible in its photo. Photos that do not suit the topic are refused |
| Then wrote facts that only described the photos | "A stream flows past a white car" teaches nothing | Added a worked example of good and bad facts, and moved this step to a bigger Gemini model |
| Always ran the bad work attack on the plant example | The user attacked their own lesson and the result made no sense | Attacks now use the latest lesson |
| Wrote plain scripts with a flat voice | The user said it sounded like someone reading aloud | Compared models and voices on the same photos. The user chose Qwen, a story style and the voice Ishita |
| Set a limit of three photos | There was no good reason for it. The user questioned it | Raised to six |
| The new checker passed lines that were true but not in the teacher's facts | It got 35 of 40 test lines right | It must now name anything added before it decides |
| Then became too strict, and rejected lines it had already passed | An honest writer fell to 0 trust in a test | Passed lines stay passed, and friendly wording is allowed. 38 of 40 on the last test |
| Tried to have an NVIDIA model look at the photos | Every photo request failed with an error from NVIDIA | Gemini describes the photos in words, and the other models read those |
| Built the video before the script was checked | A rejected script meant a wasted video | The check now comes first |
| Suggested a cloud of dots for the opening | Dumroo's own page already does that, so it would look copied | Replaced with a pencil that writes our name. The user asked for something that suits a school |
| The checker passed "oxygen, the very air we breathe" | New test lines like it: only 1 of 6 were caught | A clearer rule with an example of each side. 5 of 6 are caught now |
| Added a code rule that rejected any line where the checker noted an addition | It only ever rejected friendly words such as "thirsty roots" | Removed it |
| The checker passed meaningless text ("--record") as a "hook" | Found through a mistyped command | Lines under three words are refused by code, and the rule covers off-topic lines. 16 of 16 caught |
| Drew the agents as small circles on a web of dots | The user did not like it. The agents filled about 7% of the space, and the script was squeezed below | Replaced with a desk: the script is the biggest thing, and the agents are cards around it |
| The page showed a rejected line before the map had reached the check | Seen in a screenshot | The page now gets every draft, and shows only what the log has reached |
| Left out a line that failed twice, because a teaser line claimed to teach the same fact | One lesson never said that plants give out oxygen | The teacher's own words always go in. A test covers it |
| `npm test` failed on a fresh copy, because three tests need the built page | Ran it in a clean copy | `npm test` now builds the page first |
| Told the photo AI to never mention written text, and turned every lesson into a story | The user uploaded exam rules. The sign said "don't cheat", and the app wrote about being quiet | It now reads the words in every photo, and picks one of three tones |
| Quietly fell back to the plain facts when one photo did not suit the lesson | A full run on the user's exam photos. A parking photo was shown for the admit card line | Such a photo may be left out, and the log says so |
| Adding all photos again after removing one did nothing and showed no message | The user reported it | Fixed, with a clear message beside the photos |
| Never compared the title with the facts | The user made a video called "How To Buy A Car" from exam rules | A lesson with a title about something else is refused. 14 of 14 test titles were judged right |
| Left the form full after a lesson was made, with no way on from the finished reel | The user thought the page had to be refreshed | The form empties itself, and there is a "Make another lesson" button |
| Aide cut a lesson fact in half with a stray character | Seen while reading its answers | Facts must be whole sentences, or another model is asked |
| Sent ten messages to the AI in groups and then all at once | One got no answer | Each message is read on its own, five at a time |
| Forgot to save the new tone in the database, so no lesson could start | 31 tests failed | Fixed before it was used |
| The checker passed "even in the dark, it keeps working" about a plant making food, because the photo was taken at night | Found by reading a live script | Hooks may not hint at anything untrue. 18 of 18 in a new test |
| Put the log and the attacks below the screen | The user asked what a judge who does not scroll would see | They are now beside the script |
| The no-AI check passed "Roots take in soil", because every word was in the fact | One AI helper tested the public copy with its own lies | Every word of the fact must now be there, in order |
| Said the log could not be edited, but only blocked changing and deleting lines | A second AI, asked to attack the code, replaced a line and raised a score | Replacing is blocked too, with a test |
| Let a punished owner add a new agent at once | The same review | Such an owner is refused. A new owner name still works, and we say so |
| Facts for an old topic could land under a new one | A code review found it | An answer for an old topic is dropped, with a message |
| A plain search for "what is engine" offered a Chrysler engine | Seen before building the research | The AI names the article, checks that it fits, and our code checks every quote |
| Planned one shared network for everybody on the public site | Two judges could have stopped each other's agents | Every visitor gets a private network |

The recorded example lesson was chosen from several takes, because it shows a real correction. Live runs often pass first time.
| A cheat could let a friend check its lie while the trusted checker was busy | AI wrote the attack as a test, and the lie passed | A writer must now wait for a trusted checker who is only busy |
| After a correction, one video said the same line twice | Made videos about an engine, a satellite dish and exam rules, and watched them | A story that repeats a line is not used. The teacher's own words go in |
| The first close-ups cut the labels off a drawing, and crashed on wide photos | Looked at the pictures, and tried seven photo shapes | Pictures with words stay whole. All seven shapes work |
| Joining the video needed more memory than the free server has | Ran the whole app in a container with 1 GB | Picture and sound are joined separately: 1.7 GB on the laptop became about 0.6 GB on the server |

## Ideas and where they came from
| Idea | From |
|---|---|
| LessonCrew: photos to a trusted lesson reel, made by three agents | User |
| AI courtroom for rejected work | User suggested the courtroom, AI suggested using it for appeals |
| Teacher's key facts as the source of truth | AI |
| Secret test jobs for the checker (not built) | AI |
| Agents correct each other's work | An outside idea the user shared, adapted by AI |
| Repeating a rejected lie is punished at once | AI |
| Let the AI research a topic by itself | User |
| Check every quote in code, not with AI | AI |
