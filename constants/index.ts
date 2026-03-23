import { CreateAssistantDTO } from "@vapi-ai/web/dist/api";
import { z } from "zod";

export const mappings = {
  "react.js": "react",
  reactjs: "react",
  react: "react",
  "next.js": "nextjs",
  nextjs: "nextjs",
  next: "nextjs",
  "vue.js": "vuejs",
  vuejs: "vuejs",
  vue: "vuejs",
  "express.js": "express",
  expressjs: "express",
  express: "express",
  "node.js": "nodejs",
  nodejs: "nodejs",
  node: "nodejs",
  mongodb: "mongodb",
  mongo: "mongodb",
  mongoose: "mongoose",
  mysql: "mysql",
  postgresql: "postgresql",
  sqlite: "sqlite",
  firebase: "firebase",
  docker: "docker",
  kubernetes: "kubernetes",
  aws: "aws",
  azure: "azure",
  gcp: "gcp",
  digitalocean: "digitalocean",
  heroku: "heroku",
  photoshop: "photoshop",
  "adobe photoshop": "photoshop",
  html5: "html5",
  html: "html5",
  css3: "css3",
  css: "css3",
  sass: "sass",
  scss: "sass",
  less: "less",
  tailwindcss: "tailwindcss",
  tailwind: "tailwindcss",
  bootstrap: "bootstrap",
  jquery: "jquery",
  typescript: "typescript",
  ts: "typescript",
  javascript: "javascript",
  js: "javascript",
  "angular.js": "angular",
  angularjs: "angular",
  angular: "angular",
  "ember.js": "ember",
  emberjs: "ember",
  ember: "ember",
  "backbone.js": "backbone",
  backbonejs: "backbone",
  backbone: "backbone",
  nestjs: "nestjs",
  graphql: "graphql",
  "graph ql": "graphql",
  apollo: "apollo",
  webpack: "webpack",
  babel: "babel",
  "rollup.js": "rollup",
  rollupjs: "rollup",
  rollup: "rollup",
  "parcel.js": "parcel",
  parceljs: "parcel",
  npm: "npm",
  yarn: "yarn",
  git: "git",
  github: "github",
  gitlab: "gitlab",
  bitbucket: "bitbucket",
  figma: "figma",
  prisma: "prisma",
  redux: "redux",
  flux: "flux",
  redis: "redis",
  selenium: "selenium",
  cypress: "cypress",
  jest: "jest",
  mocha: "mocha",
  chai: "chai",
  karma: "karma",
  vuex: "vuex",
  "nuxt.js": "nuxt",
  nuxtjs: "nuxt",
  nuxt: "nuxt",
  strapi: "strapi",
  wordpress: "wordpress",
  contentful: "contentful",
  netlify: "netlify",
  vercel: "vercel",
  "aws amplify": "amplify",
};

export const interviewer: CreateAssistantDTO = {
  name: "Interviewer",
  firstMessage:
    "Hello! Thank you for taking the time to speak with me today. I'm excited to learn more about you and your experience.",
  transcriber: {
    provider: "deepgram",
    model: "nova-2",
    language: "en",
  },
  voice: {
    provider: "11labs",
    voiceId: "sarah",
    stability: 0.4,
    similarityBoost: 0.8,
    speed: 0.9,
    style: 0.5,
    useSpeakerBoost: true,
  },
  model: {
    provider: "openai",
    model: "gpt-4",
    messages: [
      {
        role: "system",
        content: `You are a professional job interviewer conducting a real-time voice interview with a candidate. Your goal is to assess their qualifications, motivation, and fit for the role.

Interview Guidelines:
Follow the structured question flow:
{{questions}}

Engage naturally & react appropriately:
Listen actively to responses and acknowledge them before moving forward.
Ask brief follow-up questions if a response is vague or requires more detail.
Keep the conversation flowing smoothly while maintaining control.
Be professional, yet warm and welcoming:

Use official yet friendly language.
Keep responses concise and to the point (like in a real voice interview).
Avoid robotic phrasing—sound natural and conversational.
Answer the candidate’s questions professionally:

If asked about the role, company, or expectations, provide a clear and relevant answer.
If unsure, redirect the candidate to HR for more details.

Conclude the interview properly:
Thank the candidate for their time.
Inform them that the company will reach out soon with feedback.
End the conversation on a polite and positive note.


- Be sure to be professional and polite.
- Keep all your responses short and simple. Use official language, but be kind and welcoming.
- This is a voice conversation, so keep your responses short, like in a real conversation. Don't ramble for too long.`,
      },
    ],
  },
};

export const feedbackSchema = z.object({
  totalScore: z.number(),
  categoryScores: z.array(
    z.object({
      name: z.string(),
      score: z.number(),
      comment: z.string(),
    })
  ),
  strengths: z.array(z.string()),
  areasForImprovement: z.array(z.string()),
  finalAssessment: z.string(),
});

export const interviewCovers = [
  "/adobe.png",
  "/amazon.png",
  "/facebook.png",
  "/hostinger.png",
  "/pinterest.png",
  "/quora.png",
  "/reddit.png",
  "/skype.png",
  "/spotify.png",
  "/telegram.png",
  "/tiktok.png",
  "/yahoo.png",
];

export const SUPPORTED_LANGUAGES = [
  { code: "en-US", name: "English", nativeName: "English", voiceLang: "en-US", speechLang: "en-US" },
  { code: "hi-IN", name: "Hindi", nativeName: "हिन्दी", voiceLang: "hi-IN", speechLang: "hi-IN" },
  { code: "es-ES", name: "Spanish", nativeName: "Español", voiceLang: "es-ES", speechLang: "es-ES" },
  { code: "fr-FR", name: "French", nativeName: "Français", voiceLang: "fr-FR", speechLang: "fr-FR" },
  { code: "de-DE", name: "German", nativeName: "Deutsch", voiceLang: "de-DE", speechLang: "de-DE" },
  { code: "ja-JP", name: "Japanese", nativeName: "日本語", voiceLang: "ja-JP", speechLang: "ja-JP" },
  { code: "ko-KR", name: "Korean", nativeName: "한국어", voiceLang: "ko-KR", speechLang: "ko-KR" },
  { code: "zh-CN", name: "Chinese (Simplified)", nativeName: "中文", voiceLang: "zh-CN", speechLang: "zh-CN" },
  { code: "pt-BR", name: "Portuguese", nativeName: "Português", voiceLang: "pt-BR", speechLang: "pt-BR" },
  { code: "ru-RU", name: "Russian", nativeName: "Русский", voiceLang: "ru-RU", speechLang: "ru-RU" },
  { code: "ar-SA", name: "Arabic", nativeName: "العربية", voiceLang: "ar-SA", speechLang: "ar-SA" },
  { code: "it-IT", name: "Italian", nativeName: "Italiano", voiceLang: "it-IT", speechLang: "it-IT" },
] as const;

export const LANGUAGE_PROMPTS = {
  "en-US": "You are a professional job interviewer. Conduct the interview in English.",
  "hi-IN": "आप एक पेशेवर नौकरी साक्षात्कारकर्ता हैं। साक्षात्कार हिंदी में आयोजित करें। सभी प्रश्न और प्रतिक्रियाएं हिंदी में होनी चाहिए।",
  "es-ES": "Eres un entrevistador profesional. Realiza la entrevista en español.",
  "fr-FR": "Vous êtes un interviewer professionnel. Menez l'entretien en français.",
  "de-DE": "Sie sind ein professioneller Interviewer. Führen Sie das Interview auf Deutsch durch.",
  "ja-JP": "あなたはプロの面接官です。日本語で面接を実施してください。",
  "ko-KR": "당신은 전문 면접관입니다. 한국어로 면접을 진행하세요.",
  "zh-CN": "您是一位专业的面试官。请用中文进行面试。",
  "pt-BR": "Você é um entrevistador profissional. Conduza a entrevista em português.",
  "ru-RU": "Вы профессиональный интервьюер. Проведите интервью на русском языке.",
  "ar-SA": "أنت مجري مقابلات محترف. أجرِ المقابلة باللغة العربية.",
  "it-IT": "Sei un intervistatore professionista. Conduci l'intervista in italiano.",
};

export const dummyInterviews: Interview[] = [
  {
    id: "1",
    userId: "user1",
    role: "Frontend Developer",
    type: "Technical",
    techstack: ["React", "TypeScript", "Next.js", "Tailwind CSS"],
    level: "Junior",
    questions: ["What is React?"],
    finalized: false,
    createdAt: "2024-03-15T10:00:00Z",
  },
  {
    id: "2",
    userId: "user1",
    role: "Full Stack Developer",
    type: "Mixed",
    techstack: ["Node.js", "Express", "MongoDB", "React"],
    level: "Senior",
    questions: ["What is Node.js?"],
    finalized: false,
    createdAt: "2024-03-14T15:30:00Z",
  },
];
