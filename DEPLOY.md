# Put LessonCrew online

You need a GitHub account. You do not need any keys: the public demo uses recorded AI replies.
Pick one host. You can also use both, as two separate links.

| | Railway | Render |
|---|---|---|
| Cost | $5 of credit for up to 30 days, then a free plan | Free plan |
| Card | Its docs say no card | Render says no card, but some users report being asked for one |
| When nobody visits | Stays awake during the trial. Sleeps on the free plan | Sleeps after 15 minutes. The next visit takes about a minute |

Never add your AI keys on the host. The public demo does not need them.

## 1. Put the code on GitHub

1. On github.com press **New repository**. Name it `lessoncrew`. Do not add a README. Press **Create**.
2. Open a terminal in the project folder and run:

   ```
   git init -b main
   git add .
   git ls-files
   ```

3. Read the list before you go on.
   - It must NOT show `.env`, or anything that starts with `photos/`, `designs/`, `data/`, `.claude/` or `node_modules/`. (`.env.example` is fine. It has no keys.)
   - It MUST show `example/photos/plant.jpg`, `Dockerfile` and `recorded/`.
   - If `.env` is in the list, stop. Do not push.
4. Send it. Copy your own address from the GitHub page:

   ```
   git commit -m "LessonCrew"
   git remote add origin https://github.com/YOUR-NAME/lessoncrew.git
   git push -u origin main
   ```

Do not drag the folder onto the GitHub website. That way skips `.gitignore`, so your keys could be uploaded.
If a key ever gets onto GitHub, make a new key and cancel the old one. Deleting the file is not enough.

## 2a. Railway

1. Go to railway.com and sign in with GitHub. Railway may check your GitHub account by itself.
2. Make a new project from your GitHub repo and choose `lessoncrew`. It reads `railway.json` and `Dockerfile`, so there is nothing to fill in.
3. Wait until the deployment is marked as successful.
4. Open the service, then **Settings**, **Networking**, **Public Networking**, and press **Generate Domain**. If it asks for a port, use the one the app prints in the deploy log.
5. That address is your link.

## 2b. Render

1. Go to render.com and sign in with GitHub.
2. Press **New**, then **Blueprint**, and choose `lessoncrew`. It reads `render.yaml`.
3. Check that the plan says **Free**, then confirm.
4. When it is live, your link ends in `.onrender.com`.

If it asks for a card and you do not want to give one, stop and use Railway.

## 3. Check the link

1. Open `YOUR-LINK/healthz`. It should open without an error.
2. Open the link in a private window and go through the plant lesson to the end.
3. Open it on your phone too. You should not see what you did in the private window.
4. On Render, or on Railway's free plan, open the link a few minutes before a judge does, so it is awake.

If the page does not open, read the deploy log on the host first.

## 4. When the Railway trial ends

- The trial ends after 30 days, or earlier if the $5 is used up. **Then the app stops.**
- To bring it back, choose the Free plan (or a paid one) on Railway's Plans page and deploy again.
- Keep the same project and service. We found no official promise that the address stays the same, so check the link afterwards.
- Do not open a second account for another trial. Railway checks for this, and people report being banned for it. A new account would also get a new project, so do not count on getting the same link.
- If judging may take longer than 30 days, put the Render link in your submission as a backup.

## 5. Turn it off

- Railway: open the project settings and delete the project.
- Render: open the service settings and delete the service.
- Your code stays on GitHub and on your computer.

Each new push to GitHub normally deploys again. Visitors start fresh after every deploy, restart or sleep, because the demo keeps nothing on disk.
