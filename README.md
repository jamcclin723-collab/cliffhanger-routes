# Cliffhanger Routes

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

- Names aren't accounts. Each phone remembers the name typed in, the same way people sign a whiteboard. Change it from the ☰ menu.
- Anyone (with the code, if set) can edit or take down any route.
- The board refreshes every 20 seconds and whenever the app is reopened.
