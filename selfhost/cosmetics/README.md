# Card backs and table backgrounds

Our own cosmetics for the self-hosted server (roadmap Phase 6b). Each image file here becomes one choice in the game's
settings. The file name is the name players see, so `Twin Suns.png` shows as "Twin Suns".

| Folder | What | Size | Notes |
|---|---|---|---|
| `cardbacks/` | The back of every card in your deck and hand, as your opponents see them | **718 × 1000 px**, portrait (a real card's shape) | Fill the whole image: the game rounds the corners itself. Keep text and logos a little away from the edges. Card backs are drawn small (often 60–120 px wide), so bold designs read best. |
| `backgrounds/` | The table behind the board | **2880 × 1800 px** (16:10) | Cropped to fit the window, so keep the important part near the middle. The board's dark panels cover most of it, so a darker, low-detail image keeps the cards easy to read. |

PNG, JPEG or WebP all work. The deploy converts them to WebP. Try to keep each file under about 5 MB.

These are the same sizes as Karabast's own default card back and table background.

## What the deploy does with them

`deploy.sh` runs `selfhost/cosmetics-tool/build-cosmetics.js` over this folder:
- each image is converted to WebP, and shrunk to the size above if it's larger (a smaller one keeps its size);
- Caddy serves the converted files under `/cosmetics/` on the play site;
- it writes the list of choices, which the stack's database step loads.

A choice's id comes from its file name: `Darth Vader LAW Sleeves.png` is `cardback-darth-vader-law-sleeves`. Players' choices
are kept in their browsers by id, so:
- **replacing** an image under the same name keeps everyone's choice, and they see the new image after the deploy;
- **renaming** or **removing** one sends anyone who had chosen it back to the default;
- two files whose names differ only in punctuation or capitals (`Black Sleeves.png` and `black-sleeves.jpg`), or a file
  named "Default", stop the deploy with a message saying which to rename.

Karabast's own card back and table background are always there as "Default".
