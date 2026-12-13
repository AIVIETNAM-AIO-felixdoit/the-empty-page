![The Empty Page](docs/banner.jpg)

# The Empty Page

**Open a science textbook, cut out every man, see what is left, then add the women who belong there.**

[![Live demo](https://img.shields.io/badge/demo-live-17604f)](https://aivietnam-aio-felixdoit.github.io/the-empty-page/)
[![Video](https://img.shields.io/badge/video-2_min-c4302b)](https://youtu.be/25DfUpmAZHY)
[![Runs in the browser](https://img.shields.io/badge/runs_in-the_browser-ffe03a)](#how-it-works)
[![Transformers.js](https://img.shields.io/badge/models-Transformers.js-8a5cf0)](https://github.com/huggingface/transformers.js)
![InnovateHER Hackathon](https://img.shields.io/badge/InnovateHER-Hackathon_2026-2c7362)
[![MIT license](https://img.shields.io/badge/license-MIT-555)](LICENSE)

- **[Live demo](https://aivietnam-aio-felixdoit.github.io/the-empty-page/)**: four real textbook chapters are ready to open, and any PDF can be checked
- **[Demo video](https://youtu.be/25DfUpmAZHY)**: 2 minutes 19 seconds
- **[Devpost submission](https://devpost.com/software/the-gift-council)**: write-up and gallery
- **Track**: Education & Opportunity
- Built during the **InnovateHER Hackathon: Girls Who Code** (Devpost, December 2026)

## The problem

A girl who opens the galaxies chapter of a free, widely used astronomy textbook meets 17 named men and 2 named women. She sees three portraits, all of men. The text says "he", "him" or "his" 73 times and "she" once. The chapter discusses dark matter in galaxies and never mentions Vera Rubin, whose measurements of galaxy rotation were key evidence for it.

That chapter is not unusual. A 2024 study of 1,255 school textbooks from 34 countries found women and girls underrepresented in them ([Crawfurd, Saintis-Miller and Todd, PLOS ONE](https://doi.org/10.1371/journal.pone.0310366)). Teachers can see that something is off, but counting a whole chapter by hand is slow, and a count alone does not tell them who to add or on which page.

## What you can do with it

Open a sample chapter, or choose a PDF of your own. The pages are laid out on a cutting mat, and a panel shows how many men and women appear in the pictures, in the names and in the pronouns. Switch to **Men cut out** and every man's picture, name and pronoun is cut out of the paper until you can see the mat through the holes. Switch to **Women added** and a yellow note appears next to each passage that matches the work of a woman the chapter leaves out.

![A chapter with the men cut out](submission/gallery/2-men-cut-out.png)

- Open any page large and click a person to see why they were labelled that way, and change it.
- Drag a box round someone the app missed. It traces them and adds them to the count.
- Read the passage and the biography side by side, then keep the suggestion or leave it out.
- Print a short chapter report to bring to a department meeting or send to a publisher.

In the nuclear chemistry chapter, for example, the app puts Ida Noddack next to the paragraph on the first reported fission. She suggested in 1934 that a heavy nucleus could break into large pieces, five years before the date given in the book.

![Ida Noddack next to the passage on nuclear fission](submission/gallery/5-noddack.png)

## How it works

```mermaid
flowchart LR
  PDF[Your PDF] --> T[Text with positions]
  PDF --> F[Pictures]
  T --> N[BERT finds names] --> W[25,000 Wikidata records]
  F --> D[DETR finds people] --> S[SlimSAM traces them]
  D --> C[CLIP judges how they are shown]
  W -- caption names the person --> C
  T --> P[Passages] --> M[MiniLM] --> B[1,631 women's biographies]
  S --> V[Pages with holes and notes]
  C --> V
  W --> V
  B --> V
```

Five models run inside the browser tab, in a worker. There is no server, no account and no key, and the PDF is never uploaded. The browser does fetch the models from Hugging Face once (about 280 MB) and small portraits from Wikimedia.

Names come first. A name is looked up in a list of about 25,000 scientists and other public figures built from Wikidata, and the recorded gender is used. If a caption opens with the name of the person in the picture, that record is used instead of a guess from the pixels. Only people nobody names are judged by CLIP, against 18 short descriptions such as "a photo of a man".

When the evidence is weak the label is "not clear". That covers figures smaller than 48 pixels, anyone below 80% confidence, surnames shared by a man and a woman, and cases where the two picture models disagree on whether something is a person. Nobody in that group is cut out or counted as a man or a woman.

For suggestions, the chapter is split into passages of about three sentences, and each is compared with the biographies of 1,631 women in science. Women the chapter already names are skipped. Life stories are skipped too, because they match other life stories instead of the science.

| Step | Code |
|---|---|
| Text, positions and pictures from the PDF | [`app/src/pipeline/pdf.js`](app/src/pipeline/pdf.js) |
| Names, surnames and pronouns | [`app/src/pipeline/text.js`](app/src/pipeline/text.js) |
| The models and the "not clear" rules | [`app/src/pipeline/models.js`](app/src/pipeline/models.js) |
| Turning a mask into a paper outline | [`app/src/pipeline/trace.js`](app/src/pipeline/trace.js) |
| Matching passages to women | [`app/src/pipeline/suggest.js`](app/src/pipeline/suggest.js) |
| Building the dataset | [`data-build/`](data-build) |

## What it found

These are the app's own counts on four chapters of OpenStax books, without corrections. The samples were analysed ahead of time with this same code so that they open at once. Add `?live` to the address to run the models yourself.

| Chapter | Pages | Men / women in pictures | Men / women named | he / she |
|---|---|---|---|---|
| Astronomy 26, Galaxies | 30 | 3 / 0 | 17 / 2 | 73 / 1 |
| Physics 7, Newton's Law of Gravitation | 24 | 2 / 0 | 11 / 0 | 26 / 0 |
| Chemistry 21, Nuclear Chemistry | 62 | 4 / 0 | 16 / 2 | 37 / 1 |
| Astronomy 17, Analyzing Starlight | 30 | 2 / 2 | 11 / 4 | 18 / 24 |

The last chapter is a useful contrast. It tells the story of Annie Jump Cannon and the women who classified the stars at Harvard, and the count shows it.

We then went through every illustrated page of the four chapters by eye. The app called 13 people in pictures a man or a woman, and all 13 match the photograph or its caption. It marked 16 more as "not clear", and two of those are only a hand. The clearest miss is the painting of Newton under the apple tree in the physics chapter. Photographers thanked in picture credits are counted as named people too, which adds a man or two to three of the chapters.

## Run it

You need Node 22 or newer and a recent version of Chrome, Edge or Firefox.

```bash
git clone https://github.com/AIVIETNAM-AIO-felixdoit/the-empty-page.git
cd the-empty-page/app
npm install
npm run dev
```

Other commands, from the same folder:

```bash
npm test         # names, pronouns, matching, outlines and labels
npm run build    # static site in app/dist
```

There are no environment variables. On our laptop, using only the processor, a 30-page chapter takes about three minutes once the models are downloaded. Files longer than 80 pages are checked up to page 80.

## What went wrong on the way

The first outlines were useless. Given only a box, SAM returned the background behind a portrait more often than the sitter. Giving it points where a body should be (head, chest, shoulders) fixed most of them, and if the mask still fills nearly the whole box the app tries again with fewer points.

Late in the project we went through every page by eye and found two people on page 38 of the chemistry chapter that the app had left out. DETR was 98% sure of them, but CLIP called the picture "not a person" and won the argument. Now a confident detection is kept and marked "not clear". The same pass showed a drawing labelled as Albert Einstein because the last line of its caption mentions him, so only the first line of a caption counts now.

Smaller ones: "More accurate dates" was read as Thomas More, the island of Rhodes as Cecil Rhodes, and "Hubble" in "Hubble Space Telescope" as a man. Each of these rules is in [`text.js`](app/src/pipeline/text.js), and most have a test in [`tests/text.test.mjs`](tests/text.test.mjs).

## Limits

- A picture shows how someone is presented, not who they are. The two-label count serves non-binary people poorly, and any label can be wrong.
- Wikidata and Wikipedia have their own gaps. Women they miss cannot be suggested, and well-documented ones from Europe and North America are overrepresented.
- A suggestion means the passage and the biography are about similar things. A teacher should read both before using it.
- The name model and the pronoun list are English only.
- Four chapters is a small test. Scanned books and textbooks with many small group photos have not been measured.
- We have not yet tried it with a class or a teacher.

## Credits

- Sample chapters: OpenStax [Astronomy](https://openstax.org/details/books/astronomy), [Physics](https://openstax.org/details/books/physics) and [Chemistry](https://openstax.org/details/books/chemistry), CC BY 4.0. Access for free at openstax.org.
- People and recorded gender: [Wikidata](https://www.wikidata.org), CC0, through [QLever](https://qlever.dev).
- Biographies: English Wikipedia contributors, CC BY-SA 4.0. Portraits load from Wikimedia Commons under the licence on each file.
- Models: [DETR](https://huggingface.co/Xenova/detr-resnet-50), [SlimSAM](https://huggingface.co/Xenova/slimsam-77-uniform), [CLIP](https://huggingface.co/Xenova/clip-vit-base-patch32), [BERT NER](https://huggingface.co/Xenova/bert-base-NER) and [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2), run with Transformers.js.
- Libraries: pdf.js, Transformers.js, Vite, and the Schibsted Grotesk typeface (OFL). The demo video was made with HyperFrames and Playwright.
- AI tools: built with coding help from Claude Code, which also helped with the write-up and the video. The thumbnail was AI-generated.

The code is under the [MIT license](LICENSE). The biographies in `app/public/data/women.json` stay under CC BY-SA 4.0, and the sample chapters under CC BY 4.0.
