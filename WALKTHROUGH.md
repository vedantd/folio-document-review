# A 90-second walkthrough

**0–20 seconds · Start with the discrepancy.** Open the original treatment plan. “I focused on the point where a document becomes evidence for a rule. Page one has eight tick labels but no axis title. Page two has a member ID that looks right until you compare the last two digits.” Select the second issue to show the exact field.

**20–35 seconds · Change one input.** Switch Northstar to Harbor. “This payer has no chart rule. I can change the checklist without rereading the PDF. The member ID still fails.” Open Run trace and point to Reused. Switch back to Northstar.

**35–60 seconds · Show the counterexample.** Return to Document review, open View corrected PDF, and expand Chart x-axis label. Then use the document title menu to open Invisible chart title. “Both files return the same words from PDF text extraction. Only one renders them. The model checks for visible title-like ink, and the code checks what the text says. Disagreement sends this to review.” Open Run trace to show the title and score.

**60–80 seconds · Make a page disappear.** Select Diagnostic report. “This document has 120 pages, but only 119 yielded text. The signature on page 120 still counts. We can’t claim the header is present on every page.” Click the signature, then show page coverage in Run trace.

**80–90 seconds · Close with the engineering choice.** “The useful boundary is the evidence record. It lets me change a policy, replay a decision, and identify exactly where human review is needed. The first metric I’d track is how often a document passes despite missing evidence.”

## Discussion prompts

- **Why such a small model?** Its only job is to identify the visual structure of a title below known ticks. A local model keeps that experiment fast and inspectable. This limited benchmark cannot establish that it outperforms a simpler heuristic.
- **What scales first?** Cache versioned page observations by tenant, document digest, page and extractor version. Persist coverage separately. Retry a failed page independently. Only publish a completed run for the exact input revision the reviewer opened.
- **What should be trusted?** The program selects the rule and validates the observation shape. A document can still mislead the extractor. Every output needs reviewable evidence and an explicit response to missing or contradictory data.
