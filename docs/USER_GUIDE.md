# InterviewPilot AI — user guide

InterviewPilot helps you prepare for interviews and, **when the interviewer or employer permits it**, suggests answers
during a live interview. Every suggestion is built only from facts you have reviewed and verified. If you have no
verified evidence for a question, the answer starts with **"Gap:"** and helps you answer honestly instead of inventing.

## First run

The onboarding takes you through: your name (optional), importing your CV, checking your experience, audio setup,
API keys. You can skip it and come back from **Settings › General › Show onboarding**.

## Build your knowledge base (do this first)

1. **My CV** › Upload a PDF, DOCX or TXT. The text is read on your Mac and split into suggested items.
   Optional: **Use Claude for CV extraction** (sends the CV text to Anthropic) for better splitting.
2. Every suggested item is **pending**. Open it, correct it, add detail, then tick the confirmation and click
   **Save and verify**. Reject anything wrong.
3. **My Experience** holds roles, education, qualifications, skills, achievements and leadership. Starter entries
   for your roles and education contain names only; add the real details before verifying them.
4. **My Projects**: technologies, responsibilities, outcomes, links.
5. **Knowledge Base**: prepared answers, STAR examples, evidence and employer research. Use **Test retrieval** to see
   which verified items the AI would use for a question.
6. Mark items as **Practical** (you did it) or **Theoretical** (you know it), and tag them with interview profiles
   (Technology, Healthcare, Leadership, General). The active profile decides which experience is prioritised.

Only verified items are ever sent to Claude, and only the few that match the question.

## Job profiles

Add a job: title, employer, job description, person specification, employer research, dates and status. You can
load the job description from a file. **Evidence Match** shows which requirement keywords your verified evidence
covers and which are gaps. **Interview Plan** generates likely questions. **Prepare for Interview** opens setup.

## Mock interview

Choose a focus and number of questions, then **Start Mock Interview**. Questions can be read aloud (wear headphones
so the voice is not picked up by the microphone). Answer aloud; your words appear under **My Answer**. **AI Guidance**
shows a suggested answer built from your evidence. **End Interview** opens a summary with feedback on what you
actually said. Scores are Claude's 1–5 ratings shown as percentages: coaching feedback, not a prediction.

## Live interview

1. **Interview Setup**: choose the job, check the audio, choose an answer format and length, and confirm both:
   participants have agreed to transcription and AI processing, and the interviewer or employer permits AI assistance.
   The confirmation is stored with the session.
2. **Start Interview**. The Live screen shows audio status, the transcript (Interviewer and You) and answer suggestions.
   Questions are detected automatically; you can switch an answer's format with one click or type a question yourself.
3. **Compact window** (expand icon): a small always-on-top panel with the last question and answer.
4. **Pause** stops sending audio. **Stop** ends the session and opens the summary.

While running, a banner at the top of every screen shows that audio is being captured. Raw audio is never saved.

## Answer formats

Quick talking points · Concise answer · Detailed answer · STAR answer · Technical explanation · Scenario-based answer.
Behavioural questions use STAR, technical questions use the technical format and situational questions use the
scenario format automatically. Technical, detailed and scenario answers use the more capable model.

## History and privacy

**Interview History** keeps each session's transcript, answers, analysis and latency. Export a session or everything
as JSON, delete a session, or set automatic deletion after 7, 30, 90 or 365 days in **Settings › Privacy & Data**.
What leaves your Mac: audio to Deepgram during a session; questions plus the matching verified items to Anthropic;
your CV text only if you turn on Claude CV extraction; the transcript when you ask for an analysis.
