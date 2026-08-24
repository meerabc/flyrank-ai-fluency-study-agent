# Study Material Coach Agent

A command line agent that ingests course material in PPTX or PDF form, extracts
the actual teachable concepts even from image heavy slides, generates quiz
questions, and tracks which concepts I get wrong over time so it quizzes me more
on my actual weak spots instead of randomly.

Built for the FlyRank AI Fluency track (FL-06 through FL-09). Subject agnostic
by design, works on any course material, not tied to one subject.

## What it does and for whom

For a student studying from inconsistent material, some subjects give clean
text heavy PDFs, others give abstract, image heavy slide decks with little
extractable text. This agent handles both, using Google Gemini's multimodal
input to actually read slide images, not just the text around them, then builds
an adaptive quiz from whatever it finds.

## Setup

Requires Node.js 18 or later and a free Google Gemini API key (no credit card,
from https://aistudio.google.com/).

```
git clone https://github.com/meerabc/flyrank-ai-fluency-study-agent.git
cd flyrank-ai-fluency-study-agent
npm install
```

Create a `.env` file in the project root (copy `.env.example` and fill in a real
key):

```
GEMINI_API_KEY=your_real_key_here
```

## Usage

Ingest a file and generate questions from it:

```
node src/cli.js learn "data/your-file.pptx"
```

This prints each slide or page as it is processed, skips anything with
insufficient content rather than guessing, and ends with a material id.

Start a quiz session on that material:

```
node src/cli.js quiz --material <id>
```

Answer each question in the terminal, then self report whether the answer was
correct. Sessions after the first automatically prioritize concepts answered
incorrectly more often.

## Architecture

```
File (PPTX or PDF)
  |
  v
Ingestion (src/ingest/) -- extracts text and images per page or slide
  |
  v
Gemini service (src/services/gemini.js)
  |-- extractConcept: identifies the core teachable concept, text + images
  |-- generateQuestion: writes a question and answer from that concept
  |
  v
Database (src/db/) -- materials, concepts, questions, answer_history
  |
  v
CLI (src/cli.js)
  |-- learn: runs ingestion -> extraction -> question generation -> storage
  |-- quiz: pulls weakest concepts first, asks questions, logs answers
```

## Eval results

Five eval cases were defined in the design doc before building (see
`DESIGN.md`). Real results against actual course material, one PDF (40 pages,
Backpropagation lecture) and one PPTX (27 slides, Compiler Syntax Analysis
lecture):

1. Clear text heavy PDF page: correctly extracted concepts on all readable
   pages, confirmed manually against source content.
2. Abstract image only slide (slide 21, zero text, two images, showing a left
   recursion elimination grammar table): correctly extracted the specific
   transformation rule shown in the image (productions of the form A -> A-alpha
   or beta rewritten as A -> beta-A-prime and A-prime -> alpha-A-prime or
   epsilon), matched against the actual slide content, high confidence. See
   the Screenshots section below for the original slide and the real output.
   Note: the real output preserves LaTeX notation from the source rather than
   the plain word version shown above, see Limitations below.
3. Weak spot weighting: first quiz session on the real material scored 3/5,
   missing two concepts about parser direction (bottom up progression, top down
   goal). A second session on the same material immediately after correctly
   surfaced those exact two concepts first, before the three already answered
   correctly. Second session scored 5/5.
4. No extractable content: slides 1, 2, 26, and 27 of the real PPTX (title
   slide, section dividers) were correctly flagged as insufficient content and
   skipped, rather than a forced guess.
5. Repeat quiz variety: covered by the weak spot reordering in case 3, since
   question order changes based on history rather than always following the
   same sequence.

## Screenshots

**Full `learn` run on real course material (27 slide PPTX):**

![Full learn command run showing all 27 slides processed](screenshots/learn-command-full-run.png)

**Original slide 21 (image only, zero text) versus the agent's extraction:**

![Original slide 21 content, two worked examples of left recursion elimination](screenshots/slide21-original-content.png)

![Agent's extracted concept from slide 21, read entirely from the images](screenshots/slide21-extraction-result.png)

**First quiz session, 3/5 correct:**

![First quiz session with two concepts answered incorrectly](screenshots/quiz-session-full-run.png)

**Second quiz session on the same material, weak spots correctly prioritized first, 5/5:**

![Second quiz session showing the two previously wrong concepts asked first](screenshots/quiz-session-weak-spot-verified.png)

## Limitations, honestly

- Quiz answers are self graded by typing y/n rather than automatically checked,
  since these are open ended questions where correct answers can be phrased
  many ways. This relies on honest self assessment.
- Processing speed is slow by design. The `learn` command paces requests 3
  seconds apart to stay under Gemini's free tier rate limit (15 requests per
  minute), and each slide costs 2 requests, extraction plus question
  generation. A file with many slides can take several minutes to fully
  process. This is a deliberate tradeoff for staying on the free tier rather
  than a performance bug, see `BUILDLOG.md` for the rate limits actually hit
  during development.
- Extracted concepts preserve mathematical notation as written by Gemini
  (often LaTeX, for example `$A \rightarrow A\alpha \mid \beta$`), which
  displays as literal text in the terminal rather than rendered notation. This
  is a deliberate scope decision, not an oversight, plain word descriptions
  were tested and made complex formulas harder to read, and a proper rendering
  surface would need a web frontend, out of scope for a CLI agent at this
  stage.
- Only PPTX and PDF are supported. DOCX and other formats are not implemented.
- Single user, local SQLite database, no multi user support in this version.
- Free tier usage means Google may use submitted content to improve their
  products, per their free tier terms. Personal study material only, nothing
  sensitive should be uploaded.

## Built with AI

This agent was built with Claude as a coding and design partner. Claude wrote
the code after each design decision was discussed, researched real current free
tier API options rather than relying on potentially outdated training data,
and helped debug three real library bugs found during testing against actual
course material (a `pdf-parse` API version mismatch, a PPTX slide duplication
bug, and a malformed image data bug). Full detail in `BUILDLOG.md`.