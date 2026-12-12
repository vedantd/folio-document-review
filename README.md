# Folio

**Can a PDF pass a text check for a label that nobody can see?**

Yes. A search layer can contain a perfectly spelled axis title even when the page shows only tick marks. Folio tests that failure mode in a small prior authorization document reviewer.

This is an independent implementation inspired by Evan Rubel’s *Validating Clinical Documents at Scale* (Silna Health, June 17, 2026). All patients, providers and payer rules are fictional. Use only synthetic PDFs. This project does not submit authorizations or evaluate medical necessity.

## Start here

From the project root, with Python 3 installed, run

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open [localhost](http://127.0.0.1:8080/) in a current Chrome or Edge browser. The app ships with the PDF reader, model weights and five examples. No account, API keys, package installation or inference service is required to use the UI.

Select the title above the document to change examples. Select any finding to inspect its page. **Run trace** shows coverage, model evidence, policy, timings and an exportable JSON record.

| Example | Northstar v2.1 | What to inspect |
| --- | --- | --- |
| Treatment plan | 4 of 6 pass | Tick labels on p. 1, transposed member ID on p. 2 |
| Corrected plan | 6 of 6 pass | Same layout, now with a visible title and consistent headers |
| Invisible chart title | 5 pass, 1 review | Same title in the PDF text as the corrected plan, no visible ink |
| Referral | 4 of 6 pass | Expired, explicitly unsigned, service check replaces the chart check |
| Diagnostic report | 1 pass, 4 review | A scan on p. 41 breaks complete coverage. The signature on p. 120 still has evidence. |

Switch to Harbor v1.4 on the original plan. The chart check goes away, while the identity mismatch remains. The extraction result and PDF hash are unchanged. **Recheck** forces a fresh extraction. **View corrected PDF** loads a separate PDF and leaves the original untouched.

## Engineering decisions

1. **Extract first.** PDF.js supplies text and page geometry. The extractor groups words by baseline, separates distant header columns, and preserves body key/value pairs. A runtime check validates page numbers, evidence types, visual output and normalized boxes before synthesis.
2. **Give the model one narrow job.** A small logistic model inspects the rendered strip below a row of weekly ticks. Only the text layer can establish what the title says. Agreement can pass, recognizable ticks with an empty strip and no title fail, and disagreement goes to review. The model cannot select or change policy.
3. **Preserve page coverage.** At most three asynchronous chunks are in flight. Every page gets a slot, including blank scans and extraction errors. Results merge in page order. A failed or superseded job cannot silently publish a partial set.
4. **Keep policy replayable.** An explicit request date avoids midnight drift. A registry selects a versioned payer profile and document type. Shared checks and branch checks use AND. Permitted diagnostic codes use OR. An unknown policy or route throws. A policy change reads observations again without parsing the file.
5. **Treat uncertainty as meaningful.** A known header mismatch fails even if another page cannot be read. A claim about every page needs full coverage. A positive signature can be established locally. Conflicting single-valued fields are shown to a reviewer. Missing or unfamiliar fields go to review. A passing result covers only the selected checks.

See [the walkthrough](WALKTHROUGH.md) and [model notes](MODEL.md).

## Code map

| File | Responsibility |
| --- | --- |
| [extract.mjs](dist/engine/extract.mjs) | Layout, evidence schema, crop rendering and bounded scheduling |
| [vision.mjs](dist/engine/vision.mjs) | Pixel features and the trained classifier |
| [policies.mjs](dist/engine/policies.mjs) | Two fictional policies, explicit document branches and request data |
| [evaluate.mjs](dist/engine/evaluate.mjs) | Pure predicates, three-valued logic and evidence selection |
| [report.mjs](dist/engine/report.mjs) | Versioned run records and replay |
| [app.mjs](dist/app.mjs) and [views.mjs](dist/views.mjs) | In-memory document lifecycle, page rendering and review interface |
| [tests](tests/) | Core invariants and end-to-end extraction against real PDF bytes |

## Verify

Node 24 was used for the reference run. The core tests use only Node built-ins. The PDF integration tests additionally use the pinned Node build of PDF.js and a canvas implementation. All five PDFs are included.

```sh
npm run test:core
npm install
npm test
```

For replay, select **Run trace**, then **Export JSON**. Rename the exported example to `run.json` and place it in the project root. The optional third argument checks the supplied PDF against the recorded digest. No npm install is required for replay.

```sh
node scripts/replay.mjs run.json
node scripts/replay.mjs run.json harbor dist/samples/treatment-plan.pdf
```

The replayer recomputes decisions using the local policy registry. It discards serialized verdicts and checks the schema, page sequence, extractor and policy version. The hash identifies a source file. It does not authenticate a report or prove that every observation is true. Treat exports as sensitive if you introduce additional data.

## Rebuild the synthetic data

The supplied examples are directly usable. To regenerate them or refit the classifier, use Python 3.12 with the packages in `requirements.txt`, Node 24, and DejaVu fonts on your font path. Run the following from the project root.

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r requirements.txt
python3 scripts/fixtures.py
python3 scripts/train.py
npm test
```

Training calls the exact same JavaScript feature function as inference. The seed is fixed. Font and rasterization versions can change pixel-level results.

## Boundaries

The upload path is designed for English, unrotated, text-based PDFs with the field labels and spatial conventions in the examples. It expects an explicit document type, patient, member ID, service and review date. It processes up to 150 pages and 12 MiB. It does not recognize handwriting, arbitrary page layouts or image-only forms. An arbitrary PDF may contain material the extractor misses. Text-layer signature checks do not authenticate a signer. The sample code list is fictional policy data. The service name is an input to service matching, not a separate routing dimension.

There is no generative model, natural-language rule editor, external OCR service, durable task queue, payer feed, audit database or live patient workflow. Processing occurs inside the browser. The UI makes no app-level upload or analytics requests. Downloaded files remain on the user's device. This is a synthetic engineering demonstration with no clinical evaluation.

## Included software

The viewer includes PDF.js 5.6.205 under Apache 2.0, selected Lucide paths under ISC and Inter regular and bold under SIL OFL. License texts accompany these assets in `dist/vendor` and `dist/assets`. The synthetic PDF examples were generated for this project.
