# Recipe Box

Your recipes on your phone, tablet and computer, sorted into categories automatically. Light and dark themes (switch at the bottom of the menu).

There are two GitHub repositories:

| Repository | Visibility | Holds |
|---|---|---|
| `recipe-box` | Public (free GitHub Pages needs this) | The app. No recipes, no passwords. |
| `my-recipes` | **Private** | Your recipes, one small file each. |

Your devices talk to each other through `my-recipes`: each one sends its changes there and picks up everyone else's.

## Set up (once, on your computer)

**1. Turn on the website.** In `recipe-box` on GitHub: **Settings > Pages**. Under "Branch" pick `main` and `/ (root)`, then **Save**. After a minute or two the app is at `https://YOUR-USERNAME.github.io/recipe-box/`.

**2. Make a home for the recipes.** Go to https://github.com/new, name it `my-recipes`, choose **Private**, and create it.

**3. Make the token** (a password that only opens that one repository). Go to https://github.com/settings/personal-access-tokens/new
- Name: `Recipe Box`
- Expiration: the longest you are comfortable with. When it runs out, repeat this step.
- Repository access: **Only select repositories**, then `my-recipes`
- Permissions: add **Contents**, set to **Read and write**
- Generate it and copy it. GitHub shows it only once.

**4. Connect.** Open the app, choose **Settings** in the side menu, enter your username, `my-recipes` and the token, then **Connect**.

**5. Optional: automatic photo, PDF and link reading.** Create a key at https://platform.claude.com/settings/keys, add a little credit, set a monthly limit, and paste the key into Settings. This is billed separately from a Claude subscription.

## Add your phone and tablet

On the computer: **Settings > Show code to scan**. Then:

- **Android:** scan it with the camera, accept, then browser menu > **Add to Home screen**. You can then share recipes from other apps straight to Recipe Box.
- **iPhone and iPad:** open the app's address in Safari, then Share > **Add to Home Screen**. The Home Screen app keeps its own storage, so connect *inside it*: on the computer use **Copy setup code**, get it to the phone (Apple's shared clipboard, or a note you delete afterwards), and paste it into Settings in the Home Screen app. Scanning the code also works, but only connects Safari.

The setup code is a password. Do not post it anywhere. If a device is lost, delete the token on GitHub (and the Claude key), and make new ones.

## Adding recipes

| You have | Do this | Needs Claude key? |
|---|---|---|
| Text | Paste it | No |
| Word file, text file, saved web page | Choose the file | No |
| Google Doc | Paste the link, with sharing set to "Anyone with the link" | Usually |
| Private Google Doc | File > Download > Word, then choose the file. Or copy and paste the text | No |
| Photo, screenshot, PDF, web link | Add it | Yes |

**Without a key:** press **Copy instructions for Claude** (shown when you add a photo), paste that into any Claude chat with your photo, then paste Claude's reply into the app.

**Several recipes in one document** are split up and listed so you can check them and save them all at once. This works best when each recipe has its name, then "Ingredients", then "Directions".

## Using your recipes

- **Timers:** tap any time in a step, such as "20 minutes". Timers run in a strip at the bottom. Keep the app open and the phone unlocked, because a locked phone cannot ring from a web app. The app keeps the screen on while a timer runs.
- **Units:** the menu beside "Ingredients" switches between as written, cups and °F, and grams and °C. Your saved recipe is not changed.
- **Swap:** shows common substitutes. Check them yourself for allergies.
- **What's in your fridge?** (side menu): type what you have to see what you can make.
- **Sort, filters and Surprise me** are in the row under the search box. "Not made lately" uses the **I made this** button on each recipe.
- **Select** (top of the list): change the category of several recipes, or delete them, in one go.
- **Link to other recipes:** at the bottom of the edit page.
- **Undo:** a recipe's **More > Earlier versions**, or **Settings > Deleted recipes**.
- **Printable cookbook** (side menu): choose everything or one category, then print or save as PDF.

## Good to know

- Works offline. Changes sync when you are back online.
- If you edit one recipe on two devices at once, both versions are kept.
- Diet labels such as gluten-free are only added when the recipe says so. Always check ingredients for allergies.
- To teach it new category words, edit the lists in `js/classify.js`.

## For developers

Plain HTML, CSS and JavaScript with no build step. `npm test` runs the tests. `vendor/anthropic.js` is `@anthropic-ai/sdk` 1.24.0 bundled with esbuild; `vendor/qrcode.js` is `qrcode-generator` 1.4.4 (MIT). `fonts/` is Literata (OFL).
