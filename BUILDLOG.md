# Build Log

An honest account of how this agent was built, including where AI helped, where
it was wrong, and what changed from the original FL-06 spec.

## How this was built

Every decision was discussed and reasoned through together before writing code,
which LLM provider to use, how to structure ingestion, how to handle image heavy
slides, how to design weak spot tracking. AI wrote the code after each decision,
and explained the reasoning in plain terms. Every command was run manually and
every output checked before moving forward. Real bugs surfaced from testing
against actual course material, not synthetic examples, and were fixed based on
that real evidence.

## Deviation from the FL-06 spec

The spec originally assumed the Anthropic Claude API would be used, since that
was the default assumption going in. Partway through design, before any code was
written, this was corrected: the Claude API is not free, it requires a linked
payment method, which conflicts directly with this program's $0 rule. Switched
to Google Gemini API instead, which has a genuine no-card free tier and,
critically, accepts image input directly, which the Claude API also does but
Gemini's free tier made it accessible without payment. This is documented as a
deviation because the original spec named Claude API explicitly.

## Where AI helped

- Identifying that Claude API is not actually free, before any money or time was
  spent building against it.
- Researching real, current free tier alternatives (Gemini, Groq) with actual
  citations rather than assumed knowledge, since AI model pricing and free tier
  terms change frequently and specifically flagged that its own training data
  could be stale here.
- Designing the ingestion layer structure and the weak spot SQL query.
- Debugging three separate real bugs during testing, detailed below.

## Where AI was wrong, or where I course corrected it

- AI assumed the `pdf-parse` package's API without checking the installed
  version first, and the code crashed immediately with `pdfParse is not a
  function`. The installed version had moved to a class based API
  (`PDFParse`) with async methods, a real breaking change AI's training data
  did not reflect. Fixed by inspecting the actual package output directly
  rather than guessing twice.
- AI wrote PPTX ingestion code that returned 54 "slides" for a 27 slide file.
  Root cause: the `pptx-content-extractor` library returns two entries per real
  slide, one for the slide's XML content and one for its `.rels` relationship
  file (which lists that slide's image references), and the first version of the
  code treated both as separate slides. This was only caught because real course
  material was used for testing, a synthetic test might not have surfaced the
  duplication. Fixed by parsing the real slide number from the filename and
  merging both entries per slide.
- AI's first attempt at sending images to Gemini passed the full data URL
  string (`data:image/jpeg;base64,...`) directly into the API's expected raw
  base64 field, causing a large, unreadable error dump in the terminal rather
  than a clean error message. Fixed by stripping the data URL prefix and mime
  type before sending, and separately improved the test script's own error
  handling to print only the error name and message instead of letting the SDK
  dump its full raw response.
- AI recommended `gemini-3.6-flash` as the model to use, based on the newest
  model being the presumed best default. This model's free tier limit turned
  out to be only 20 requests per day, far too restrictive for processing many
  slides in one run. Switched to `gemini-2.5-flash-lite` based on research
  showing Lite variants get more generous free quotas, but that model was
  already retired for new API users on this account specifically. Settled on
  `gemini-3.5-flash-lite`, which worked, but even then hit a per minute rate
  limit (15 requests/minute) during a full 27 slide run, since each slide costs
  two API calls. Added a 3 second pacing delay between calls to stay under that
  limit, and added proper error handling so a rate limit stops the run cleanly
  with already processed work saved, rather than crashing. This whole sequence
  is a real lesson: published free tier limits vary by account and change
  often, the only reliable way to know the real limit is to hit it and read the
  actual error.
- AI's first extraction prompt asked Gemini to identify "the core teachable
  concept" without specifying how much detail to preserve. Testing against the
  real slide 21 (the left recursion example) showed the extraction was
  technically correct but too vague, it described that a transformation rule
  existed without stating what the rule actually said. This was caught by
  manually comparing the extraction against the real slide content, not by
  any automated check. Fixed by explicitly instructing the prompt to state
  rule content completely rather than just acknowledge a rule exists.
- A related design decision came up during that same fix: the corrected
  extraction naturally uses LaTeX notation for mathematical content (for
  example `$A \rightarrow A\alpha \mid \beta$`), which renders as literal text
  in a plain terminal rather than as proper mathematical notation. Considered
  forcing plain word descriptions instead, but rejected that after testing,
  since plain wording made complex formulas harder to read, not easier.
  Considered building a minimal HTML rendering surface instead, but decided
  against it for this assignment's scope, a CLI is enough to prove the agent's
  core logic works, and formatted rendering is a reasonable thing to add later
  if this becomes a web-facing tool. Documented as a known limitation rather
  than solved, a genuine scope decision, not an oversight.

## Where I made the call over AI's default assumption

- Chose to keep the scope subject agnostic rather than tied to one course,
  after noticing the first draft of the design doc's wording made it sound
  narrower than intended.
- Chose to build this as a real coded CLI agent rather than a no code Claude
  Project, specifically so the same logic could later be reused as the LLM
  integration piece of a separate backend capstone.
- Chose to implement both PDF and PPTX ingestion, with real test files from two
  different subjects, rather than testing against only one file or one subject.
- Chose self-graded answers over automated string matching for quiz correctness,
  since these are open ended questions where exact wording varies but meaning
  can still be right.

## AI cost and grounding

Google Gemini API free tier, no cost incurred. Two real free tier constraints
were hit and handled: a daily request quota (with `gemini-3.6-flash`, resolved
by switching models) and a per minute rate limit (with `gemini-3.5-flash-lite`,
resolved by pacing requests 3 seconds apart). The `learn` command logs which
slides succeeded, were skipped for insufficient content, or failed, giving a
simple usage log per run even without a paid cost dashboard.