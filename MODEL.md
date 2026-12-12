# Why render a chart that already has a text layer?

A correct word at the correct coordinates can still be invisible. The corrected and hidden-title examples contain the same text beneath the ticks. The latter uses PDF text rendering mode 3, which leaves the word searchable without painting it. A check based on text and coordinates alone cannot distinguish the pair.

## Evidence contract

The layout detector searches for at least three week ticks on one baseline, spanning over 40% of page width. The supported region starts 0.45 text heights below that baseline and extends three text heights. PDF.js renders that crop at 480 × 34. This intentionally narrow locator will miss differently formatted charts.

The classifier uses a horizontal projection profile over 12 bands plus ink mass, maximum row density, occupied rows, occupied columns and maximum column density. It learns a binary logistic decision from standardized features. The score is uncalibrated and never represents an approval probability. The two thresholds were chosen for the demo.

| Visual observation | Text-layer evidence | Outcome under the strict policy |
| --- | --- | --- |
| Score ≥ 0.85 | Recognized, centered weekly title | Pass |
| Score ≤ 0.15 | No title or other text beneath the ticks | Fail |
| Any disagreement, intermediate score, unrecognized layout or unavailable crop | Any | Review |

An unreadable page can still block a complete chart check. A definite missing label on a detected chart remains a counterexample.

## Evaluation

The training set has 900 rendered synthetic strips. The held-out set has 300 strips with different fonts, vocabulary and tick spacing. Positives contain centered titles. Negatives include empty strips, side notes and repeated numbers. Noise, blur and line artifacts vary. The held-out set comes from the same generator, so it tests a constrained distribution only.

| Metric | Reference run |
| --- | ---: |
| Correct | 293 |
| Incorrect | 0 |
| Deferred | 7 |
| Coverage | 293 / 300 (97.7%) |

The classifier scores isolated strips. Its benchmark excludes finding the chart, matching patient data, PDF parsing and policy correctness. Separate integration tests exercise the five PDFs. A centered caption can resemble a title, so a positive visual score alone is insufficient. A simpler ink-density baseline may be adequate for many templates. This demo establishes no superiority over that baseline.

## Next experiment

Freeze a corpus with unseen layout families and split by document source. Add rotated titles, cropped scans, multiple plots, invisible text and faint photocopies. Compare text-only, ink-density and the learned approach under the same review budget. Track false passes, review rate and evidence localization separately. Measure full-document latency by page count. Only then consider a heavier visual model on ambiguous regions. Its response should cite a page and crop and be rejected if it cannot be grounded.
