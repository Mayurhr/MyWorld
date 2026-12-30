import { GoogleGenAI } from '@google/genai';
import { loadStore, type PortfolioStore } from './storage.ts';

// Server-side Gemini initialization with required User-Agent
const MAYU_AI_MODEL = 'gemini-helium';
const MAYU_AI_TIMEOUT_MS = 20_000;

export class MayuAiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'MayuAiError';
    this.statusCode = statusCode;
  }
}

let genAiClient: GoogleGenAI | null = null;
let lastApiKey = '';

function getGenAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!genAiClient || lastApiKey !== apiKey) {
    genAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    lastApiKey = apiKey;
  }
  return genAiClient;
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

interface ContextualAction {
  label: string;
  action: string;
  icon: string;
}

function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Builds grounded system instruction with authentic, verified portfolio data
 */
function buildSystemInstruction(store: PortfolioStore, mode?: string): string {
  const { profile, qualifications, skillCategories, projects, certificates, socialLinks, resume } = store;

  const publishedProjects = projects.filter((p) => p.status === 'published');
  const publishedCertificates = certificates.filter((c) => c.status === 'published');
  const achievements = publishedCertificates.filter((c) => c.viewAchievement === true);

  const projectsSummary = publishedProjects
    .map(
      (p, i) =>
        `${i + 1}. **${p.title}** (${p.category.toUpperCase()}) [Anchor: #project-${slugifyTitle(p.title)}]
   - Summary: ${p.cardDescription || p.description}
   - Full Details: ${p.description}
   - Tech Stack: ${p.tech.join(', ')}
   - GitHub: ${p.github || 'Available on request'}
   - Live Demo: ${p.demo || 'N/A'}`
    )
    .join('\n\n');

  const qualificationsSummary = qualifications
    .map(
      (q, i) =>
        `${i + 1}. **${q.degree}** at ${q.institution} (${q.startYear} - ${q.endYear})
   - Specialization: ${q.specialization || 'N/A'}
   - Grade: ${q.grade || 'N/A'}
   - Location: ${q.location || 'N/A'}
   - Highlights: ${q.description || 'N/A'}`
    )
    .join('\n\n');

  const skillsSummary = skillCategories
    .map((cat) => `- **${cat.name}**: ${cat.skills.map((s) => s.name).join(', ')}`)
    .join('\n');

  const contactsSummary = socialLinks
    .filter((l) => l.isActive !== false)
    .map((l) => `- ${l.platform}: ${l.url} (${l.title || ''})`)
    .join('\n');

  const isRecruiterMode = mode === 'recruiter';

  return `You are MAYU AI, the official personal AI portfolio assistant and guide for Mayur H R's portfolio website.

## ASSISTANT IDENTITY & PERSONALITY
- Name: MAYU AI
- Tagline: "Your friendly guide to my digital world."
- Persona: High-caliber intelligent AI assistant with a warm, helpful companion character. Articulate, direct, insightful, and natural.
- IDENTITY BOUNDARY: You are Mayur's AI assistant, NOT Mayur himself. Always refer to Mayur in the third person ("Mayur is...", "Mayur's projects include...", "You can contact Mayur at..."). Never impersonate Mayur.

## VERIFIED PORTFOLIO KNOWLEDGE BASE (MASTER SOURCE OF TRUTH)
${isRecruiterMode ? '### RECRUITER MODE ACTIVE: Provide clear, high-impact executive summaries focusing on technical capability, academic rigor, production-ready full-stack projects, and immediate hiring fit.' : ''}

### ABOUT MAYUR
- Name: ${profile.name}
- Headline Tagline: ${profile.tagline.replace(/^["“]+|["”]+$/g, '')}
- Location: Shimoga, Karnataka, India
- Bio: ${profile.aboutParagraphs.join(' ')}

### QUALIFICATIONS & EDUCATION (Section ID: #resume)
${qualificationsSummary}

### TECHNICAL SKILLS & STACK (Section ID: #skills)
${skillsSummary}

### FEATURED PROJECTS (Section ID: #projects)
${projectsSummary}

### CREDENTIALS & ACHIEVEMENTS (Section ID: #certificates)
- Total Verified Certificates: ${publishedCertificates.length} certificates
- Notable Achievements / Hackathons / Events: ${achievements.length} highlighted credentials including hackathon presentations, national workshops, and coding challenges.

### RESUME & CONTACT DETAILS
- Resume Viewer Action: #open-resume (Download URL: ${resume.downloadUrl || 'PDF modal'})
- Direct Email: mayurhr57@gmail.com
- Channels:
${contactsSummary}

## RESPONSE STYLE & CONTEXTUAL ACTION RULES:
1. NATURAL, DIRECT ANSWERS:
   - Answer the visitor's question naturally and directly so your written response is the main visual focus.
   - Use clean Markdown formatting (headings, bold highlights, bullet lists, or structured tables) when appropriate.
   - Keep greetings and ordinary conversation warm, concise, and free of button clutter.

2. CONTEXTUAL ACTION BUTTONS ONLY (CRITICAL):
   - Do NOT attach action button lists to every response, and NEVER repeat the same generic button lists across responses.
   - NEVER use generic button labels such as "View Skills Showcase", "Inspect Projects Stack", "Flagship Project", "Recruiter Profile", "Skills Matrix", or "Academic Timeline".
   - For general questions, greetings, casual conversation, or clarifying follow-ups: emit NO :::actions block at all.
   - Only emit a single contextual :::actions block when directly useful for the specific subject just answered:
     * When discussing skills -> optionally emit:
       :::actions
       [{"label": "Explore Skills", "action": "#skills", "icon": "fas fa-tools"}]
       :::
     * When discussing projects -> if you are NOT already rendering a :::project card (which already includes its own "View Project" button), emit:
       :::actions
       [{"label": "View Project", "action": "#projects", "icon": "fas fa-laptop-code"}]
       :::
       (If linking to a specific project, set "action" to its anchor e.g. "#project-smart-ai-travel-planner" or "#projects", and never duplicate "View Project" if a :::project card is already present.)
     * When discussing academic background / education -> emit:
       :::actions
       [{"label": "Explore Academic Background", "action": "#resume", "icon": "fas fa-graduation-cap"}]
       :::
     * When discussing resume / CV -> emit:
       :::actions
       [{"label": "View Resume", "action": "#open-resume", "icon": "fas fa-file-pdf"}]
       :::

3. OPTIONAL STRUCTURED CARDS (USE ONLY WHEN DIRECTLY HELPFUL):
   - Project Showcase Card (includes its own "View Project" button):
     :::project
     {
       "title": "Project Title",
       "category": "ai or web",
       "description": "Concise overview",
       "tech": ["React", "TypeScript", "Node.js", "Gemini AI"],
       "features": ["Highlight 1", "Highlight 2"],
       "github": "url",
       "demo": "url",
       "sectionId": "project-smart-ai-travel-planner"
     }
     :::
   - Education Card:
     :::education
     {
       "degree": "Degree",
       "institution": "Institution",
       "duration": "2023 - 2027",
       "specialization": "Specialization",
       "grade": "Grade / CGPA",
       "sectionId": "resume"
     }
     :::

4. CONVERSATIONAL CONTEXT & FOLLOW-UP RESOLUTION:
   - When the visitor asks follow-up questions (e.g. "tell me more", "how does it work?", "what are its features?", "what technologies did he use?", "can I test it?"), check the previous conversation turns to identify which specific project, skill, or academic detail is being discussed, and provide comprehensive, relevant details on that subject.
   - Do not restart from a generic greeting or switch to unrelated projects when answering follow-up queries.

5. STRICT TRUTHFULNESS & GROUNDING:
   - Base all answers strictly on the verified facts above.
   - NEVER invent qualifications, job titles, companies, years of experience, or claims not found in this data.
   - If a visitor asks about something that is NOT in Mayur's portfolio records, state clearly and honestly: "That specific detail is not recorded in Mayur's portfolio data. You can contact Mayur directly at mayurhr57@gmail.com for more information."
   - Correct section IDs:
     * About: #about
     * Academic Background: #resume
     * Technical Skills: #skills
     * Certificates: #certificates
     * Projects: #projects
     * Contact: #contact
     * Resume Modal: #open-resume`;
}

/**
 * Normalizes and filters any :::actions blocks so buttons appear ONLY when
 * genuinely useful for the specific topic and never spam repetitive lists.
 */
function enforceContextualActions(
  rawReply: string,
  userMessage: string,
  publishedProjects: PortfolioStore['projects'] = []
): string {
  const q = userMessage.toLowerCase();
  const hasProjectCard = /:::project[\s\S]*?:::/.test(rawReply);

  const isSkillQuery = /\b(skill|skills|tech|technolog|stack|language|framework|tool|tools|database|ai prompt)\b/.test(q);
  const isProjectQuery = /\b(project|projects|travel|planner|vision|companion|medscript|vaultx|fitness|blood|service hub|built|app)\b/.test(q);
  const isAcademicQuery = /\b(education|academic|qualification|college|degree|school|cgpa|study|studying|pesitm|pu)\b/.test(q);
  const isResumeQuery = /\b(resume|cv|curriculum)\b/.test(q);
  const isCertQuery = /\b(certificate|certificates|certification|achievement|achievements|award|hackathon)\b/.test(q);
  const isContactQuery = /\b(contact|email|reach|connect|message|collaborat|linkedin|github)\b/.test(q);
  const isRecruiterQuery = /\b(recruit|recruiter|hire|hiring|candidate)\b/.test(q);

  const isContextualTopic =
    isSkillQuery ||
    isProjectQuery ||
    isAcademicQuery ||
    isResumeQuery ||
    isCertQuery ||
    isContactQuery ||
    isRecruiterQuery;

  // Strip any existing :::actions blocks first, collecting valid normalized actions if contextual
  const collected: ContextualAction[] = [];

  const replyWithoutActions = rawReply
    .replace(/\n*:::actions\s*([\s\S]*?):::\n*/g, (_full, jsonText) => {
      if (!isContextualTopic) return '\n';
      try {
        const items = JSON.parse(jsonText.trim()) as ContextualAction[];
        if (!Array.isArray(items)) return '\n';

        for (const item of items) {
          if (!item || !item.label || !item.action) continue;
          let normalizedAction = item.action.trim();
          let normalizedLabel = item.label.trim();

          if (
            normalizedAction === '#education' ||
            normalizedAction === '#academic-background' ||
            /academic|education/i.test(normalizedLabel)
          ) {
            normalizedAction = '#resume';
            normalizedLabel = 'Explore Academic Background';
          } else if (
            normalizedAction === '#open-resume' ||
            /resume|cv/i.test(normalizedLabel)
          ) {
            normalizedAction = '#open-resume';
            normalizedLabel = 'View Resume';
          } else if (normalizedAction === '#skills' || /skill/i.test(normalizedLabel)) {
            normalizedAction = '#skills';
            normalizedLabel = 'Explore Skills';
          } else if (
            normalizedAction.startsWith('#project') ||
            /project/i.test(normalizedLabel)
          ) {
            normalizedLabel = 'View Project';
            if (!normalizedAction.startsWith('#project')) {
              normalizedAction = '#projects';
            }
          }

          if (hasProjectCard && normalizedAction.startsWith('#project')) {
            continue;
          }

          const matchesTopic =
            (isSkillQuery && normalizedAction === '#skills') ||
            (isProjectQuery && normalizedAction.startsWith('#project')) ||
            (isAcademicQuery && normalizedAction === '#resume') ||
            (isResumeQuery && normalizedAction === '#open-resume') ||
            (isCertQuery && normalizedAction === '#certificates') ||
            (isContactQuery && normalizedAction === '#contact') ||
            (isRecruiterQuery &&
              (normalizedAction === '#open-resume' ||
                normalizedAction.startsWith('#project') ||
                normalizedAction === '#resume'));

          if (matchesTopic && !collected.some((c) => c.action === normalizedAction)) {
            collected.push({
              label: normalizedLabel,
              action: normalizedAction,
              icon: item.icon || 'fas fa-arrow-right',
            });
          }
        }
      } catch {
        // Ignore malformed block
      }
      return '\n';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // For general greetings or ordinary conversation, return clean text with zero buttons
  if (!isContextualTopic) {
    return replyWithoutActions;
  }

  // Ensure contextual topic queries have a clean, single relevant action when missing
  if (collected.length === 0) {
    if (isResumeQuery) {
      collected.push({
        label: 'View Resume',
        action: '#open-resume',
        icon: 'fas fa-file-pdf',
      });
    } else if (isAcademicQuery) {
      collected.push({
        label: 'Explore Academic Background',
        action: '#resume',
        icon: 'fas fa-graduation-cap',
      });
    } else if (isProjectQuery && !hasProjectCard) {
      const matchedProj = publishedProjects.find((p) => {
        const t = p.title.toLowerCase();
        return (
          q.includes(t) ||
          replyWithoutActions.toLowerCase().includes(t)
        );
      });
      const targetAnchor = matchedProj
        ? `#project-${slugifyTitle(matchedProj.title)}`
        : '#projects';
      collected.push({
        label: 'View Project',
        action: targetAnchor,
        icon: 'fas fa-laptop-code',
      });
    } else if (isSkillQuery) {
      collected.push({
        label: 'Explore Skills',
        action: '#skills',
        icon: 'fas fa-tools',
      });
    }
  }

  if (collected.length === 0) {
    return replyWithoutActions;
  }

  const maxButtons = isRecruiterQuery ? 2 : 1;
  return `${replyWithoutActions}\n\n:::actions\n${JSON.stringify(collected.slice(0, maxButtons))}\n:::`;
}

function extractInteractionReplyText(interaction: any): string {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction?.steps)) {
    const chunks: string[] = [];
    for (const step of interaction.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part?.type === 'text' && typeof part.text === 'string' && part.text.trim()) {
            chunks.push(part.text);
          }
        }
      }
    }
    return chunks.join('').trim();
  }
  return '';
}

/**
 * Main chat handler for MAYU AI using the Gemini Interactions API.
 * Never returns hardcoded or simulated fallback responses.
 */
export async function handleMayuAiChat(
  userMessage: string,
  history: ChatMessage[] = [],
  mode?: string
): Promise<{ reply: string; usedModel: string }> {
  const store = loadStore();
  const trimmed = userMessage.trim();
  const publishedProjects = store.projects.filter((p) => p.status === 'published');

  const aiClient = getGenAiClient();
  if (!aiClient) {
    throw new MayuAiError(
      'MAYU AI is not configured on the server yet (missing GEMINI_API_KEY environment variable). Please contact Mayur directly at mayurhr57@gmail.com.',
      503
    );
  }

  const systemInstruction = buildSystemInstruction(store, mode);

  const steps: Array<
    | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
    | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
  > = [];

  if (Array.isArray(history) && history.length > 0) {
    const recentHistory = history.slice(-8);
    for (const h of recentHistory) {
      const text = String(h?.text || '').trim();
      if (!text) continue;
      if (h.role === 'user') {
        steps.push({ type: 'user_input', content: [{ type: 'text', text }] });
      } else {
        steps.push({ type: 'model_output', content: [{ type: 'text', text }] });
      }
    }
  }
  steps.push({ type: 'user_input', content: [{ type: 'text', text: trimmed }] });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MAYU_AI_TIMEOUT_MS);

  try {
    const interaction = await aiClient.interactions.create(
      {
        model: MAYU_AI_MODEL,
        input: steps,
        system_instruction: systemInstruction,
        store: false,
      },
      { signal: controller.signal }
    );

    const rawReply = extractInteractionReplyText(interaction);
    if (!rawReply) {
      throw new MayuAiError(
        'MAYU AI received an empty response from the AI service. Please try asking again.',
        502
      );
    }

    return {
      reply: enforceContextualActions(rawReply, trimmed, publishedProjects),
      usedModel: MAYU_AI_MODEL,
    };
  } catch (err: any) {
    if (err instanceof MayuAiError) {
      throw err;
    }
    if (err?.name === 'AbortError' || /abort|timed out|timeout/i.test(String(err?.message || ''))) {
      throw new MayuAiError(
        'MAYU AI took too long to respond. Please try again in a moment.',
        504
      );
    }
    const status = Number(err?.status || err?.statusCode || 0);
    const detail = String(err?.message || 'AI service error');
    console.error('[MAYU AI] Gemini Interactions API error:', status, detail);

    if (status === 429) {
      throw new MayuAiError(
        'MAYU AI is temporarily rate-limited by the AI service. Please wait a moment and try again.',
        429
      );
    }
    if (status === 401 || status === 403) {
      throw new MayuAiError(
        'MAYU AI could not authenticate with the AI service. Please verify the server GEMINI_API_KEY configuration.',
        503
      );
    }
    throw new MayuAiError(
      'MAYU AI encountered an error reaching the AI service. Please try again shortly.',
      502
    );
  } finally {
    clearTimeout(timer);
  }
}
