# Recipe Box

Your recipes on your phone, tablet and computer, sorted into categories automatically. Light and dark themes (switch at the bottom of the menu; phones start dark).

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

**5. Optional: Claude for the hard ones.** The app reads PDF, Word, Excel and printed photos by itself. A Claude key adds handwriting, difficult photos and web links. Create a key at https://platform.claude.com/settings/keys, add a little credit, set a monthly limit, and paste the key into Settings. This is billed separately from a Claude subscription.

## Add your phone and tablet

On the computer: **Settings > Show code to scan**. Then:

- **Android:** scan it with the camera, accept, then browser menu > **Add to Home screen**. You can then share recipes from other apps straight to Recipe Box.
- **iPhone and iPad:** open the app's address in Safari, then Share > **Add to Home Screen**. The Home Screen app keeps its own storage, so connect *inside it*: on the computer use **Copy setup code**, get it to the phone (Apple's shared clipboard, or a note you delete afterwards), and paste it into Settings in the Home Screen app. Scanning the code also works, but only connects Safari.

The setup code is a password. Do not post it anywhere. If a device is lost, delete the token on GitHub (and the Claude key), and make new ones.

## Adding recipes

**Typing one in:** **Add recipe** opens the form. Fill in the basics, ingredients and steps. Enter starts the next line, a pasted list becomes one line each, and the dots on the left drag a line to a new spot.

Categories fill in as you type. Any you add stay, and any you take off do not come back.

**Bringing one in:** use **Or bring one in** at the bottom of the same page. The link at the top jumps to it.

| You have | Do this | Needs Claude key? |
|---|---|---|
| Text | Paste it | No |
| PDF, Word (.docx), Excel (.xlsx), CSV, text file, saved web page | Choose the file | No |
| Google Doc or Sheet | Paste the link, with sharing set to "Anyone with the link". If it does not open, download it as below | No |
| Google Doc or Sheet, any | File > Download > Word or Excel, then choose the file | No |
| Photo, screenshot or scanned PDF of printed text | Add it | No |
| Handwriting, difficult photos, web links | Add it | Yes |

**One document with many recipes** is split up for you. You see the list first, and can untick or fix any before saving. This needs a name above each recipe, plus its ingredients and steps.

**Duplicates are ignored, and you are told which.** This covers recipes you already saved and recipes that appear twice in what you add. Press **Add anyway** to keep one. Two different recipes with the same name are both kept.

Files are read on your device and are not uploaded anywhere to be read. The first photo or scan downloads about 7 MB for reading text, so do that on Wi-Fi. Old .doc and .xls files must be saved as .docx or .xlsx first.

**Handwriting without a key:** press **Copy instructions for Claude** on the Add page, paste that into any Claude chat with your photo, then paste Claude's reply into the app.

## Using your recipes

- **Timers:** tap any time in a step, such as "20 minutes". Timers run in a strip at the bottom. Keep the app open and the phone unlocked, because a locked phone cannot ring from a web app. The app keeps the screen on while a timer runs.
- **Units:** the menu beside "Ingredients" switches between as written, cups and °F, and grams and °C. Your saved recipe is not changed.
- **Swap:** shows common substitutes. Check them yourself for allergies.
- **What's in your fridge?** (side menu): type what you have to see what you can make.
- **Sort, filters and Surprise me** are in the row under the search box. "Not made lately" uses the **I made this** button on each recipe.
- **On a phone**, sorting, filters, Surprise me and Select are behind the filter button beside the search box, and sync status is in the menu.
- **Select** (top of the list): change the category of several recipes, or delete them, in one go.
- **Link to other recipes:** at the bottom of the edit page.
- **Undo:** a recipe's **More > Earlier versions**, or **Settings > Deleted recipes**.
- **Categories**: about 120 are built in. If the name does not say what a recipe is, the ingredients are used. **Settings > Sort all recipes again** updates recipes you saved earlier, and the menu lists any with **No category yet**.
- **Printable cookbook** (side menu): choose everything or one category, then print or save as PDF.

## Good to know

- Works offline. Changes sync when you are back online.
- If you edit one recipe on two devices at once, both versions are kept.
- Diet labels such as gluten-free are only added when the recipe says so. Always check ingredients for allergies.
- To teach it new category words, edit the lists in `js/classify.js`.

## For developers

Plain HTML, CSS and JavaScript with no build step. `npm test` runs the tests. `vendor/anthropic.js` is `@anthropic-ai/sdk` 1.24.0 bundled with esbuild; `vendor/qrcode.js` is `qrcode-generator` 1.4.4 (MIT). `fonts/` is Literata (OFL).
