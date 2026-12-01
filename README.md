# NI Routes

A whiteboard-style route board for the cliffhanger area: set a route, tag its tape colour and V grade, circle the start and top on the area drawing, and let climbers add their name when they send it.

## What's in here

```
public/index.html              the whole website
public/map.svg                 the top-down area map (made from your AutoCAD drawing)
netlify/functions/api.mjs      the small server that saves routes and sends
netlify.toml                   tells Netlify where things are
package.json                   one dependency: @netlify/blobs (Netlify's storage)
```

Routes and sends are stored in **Netlify Blobs**, which is built into every Netlify site. No database or accounts to set up.

## Deploy (about 10 minutes)

The site has a server function, so it must be deployed from **GitHub** or the **Netlify CLI**. Dragging the folder onto Netlify Drop won't run the function.

**Option A: GitHub (easiest to update later)**
1. Create a new GitHub repo and upload everything in this folder (keep the folder structure).
2. In Netlify: **Add new site → Import an existing project → GitHub**, then pick the repo.
3. Leave the build settings as they are (netlify.toml handles them) and click **Deploy**.

**Option B: Netlify CLI**
```
npm install -g netlify-cli
cd cliffhanger-routes
npm install
netlify deploy --prod
```

## Use it like an app

- **iPhone:** open the site in Safari → Share → **Add to Home Screen**.
- **Android:** open it in Chrome → ⋮ menu → **Install app** (or **Add to Home screen**).

It gets the NI icon, opens full screen, and always shows the latest version, so there's nothing to update.

**Keeping your name:** the home-screen app can count as a new phone. In Safari (or on your old phone), open ☰ → **Get a move code**. Then in the app, open ☰ → **I have a code** and type it. Your name, routes and sends move over. Codes work once and expire after 15 minutes. A setter can also free up a name as a backup.

## Setting a route

Tap **Set a route**, pinch to zoom in, then:
1. **Start**: tap to place the start circle. Drag the dot on its edge to make it bigger or smaller, or drag the middle to move it. The tool switches to Path by itself.
2. **Path**: tap points to weave the line through the area, like AutoCAD's spline. The curve runs smoothly from Start through your points to Finish. Drag a handle to adjust it.
3. **Feet** (optional): tap any foot spots, like kicks off the wall.
4. **Finish**: tap to place the finish circle. It resizes the same way.
Use the full-screen button (corner arrows) on the map for more room. Pinch always zooms the map.
Pick the tape colour and grade, then save. **Undo** removes the last mark.

## The area map

`public/map.svg` is the top-down map built from your AutoCAD drawing. It's a vector file, so it stays sharp at any zoom.
- Routes store their circles relative to the map. If you redraw the area later, keep the same outline and framing so existing circles still land on the right holds.
- To use a different file (a PNG or JPG works too), change `MAP_URL` near the top of the script in `public/index.html`. The area name shown on the page is `AREA_NAME` on the line above it.

## Setter mode (hidden)

For setting routes on someone else's behalf, or fixing names that got messed up. Any setter who knows the trick can use it, with no code.

**Turn it on:** tap the **NI Routes** logo 3 times quickly. A small "Setter mode" tag appears at the top.
- **Set a route:** a "Set by" box appears, so you can type anyone's name (it suggests names already on the board). It works when editing old routes too.
- **Open a route:** each name under "Sent by" gets an × to remove it, and an "Add a name" box lets you add anyone's send.

**Turn it off:** tap the "Setter mode" tag. Your own name goes back to being the default. Setter mode stays on, on that phone only, until you turn it off.
- **Free up a name:** in setter mode, open the ☰ menu to see every claimed name. Tap **Free up** next to someone's name, for example after they get a new phone. The next phone to use that name gets it, along with their existing sends.

It's hidden, not locked: anyone who discovers the 3 taps can use it. If you set a gym code (below), it still applies in setter mode, so outsiders can't make changes.

## Optional: a gym code

Anyone with the link can add routes and names. To keep random visitors out, set an environment variable in Netlify:
**Site configuration → Environment variables → Add → `GYM_CODE` = whatever you like**, then redeploy.
Viewing stays open. The first time someone on a phone adds a route or a send, they're asked for the code once.

## Try it on your computer

```
npm install
npx netlify dev
```
Then open the address it prints (usually http://localhost:8888).

## Notes

- **No accounts. Each phone owns its name.** The first phone to use a name claims it, and nobody else can use that name or remove its sends. Only the phone that set a route can edit it or take it down. A route set for someone else in setter mode belongs to whoever claims that name. Setter mode can do all of this for anyone.
- If someone gets a new phone, switches browsers, or clears their browser data, a setter frees up their name (setter mode, then ☰ menu), and they type it again on the new phone.
- The board refreshes every 20 seconds and whenever the app is reopened.
