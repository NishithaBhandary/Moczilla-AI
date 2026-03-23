import { NextRequest, NextResponse } from "next/server";
import { google } from "@ai-sdk/google";
import { vertex } from "@/lib/vertex";
import { generateText } from "ai";

interface ExpressionData {
  timestamp: number;
  expressions: {
    neutral: number;
    happy: number;
    sad: number;
    angry: number;
    fearful: number;
    disgusted: number;
    surprised: number;
  };
  faceDetected: boolean;
  lookingAtCamera: boolean;
  headPose?: {
    pitch: number;
    yaw: number;
    roll: number;
  };
  blinkDetected?: boolean;
  engagementScore?: number;
}

export async function POST(request: NextRequest) {
  try {
    const { expressionData, language = 'en-US' } = await request.json();

    if (!expressionData || !Array.isArray(expressionData)) {
      return NextResponse.json(
        { error: "Invalid expression data" },
        { status: 400 }
      );
    }

    // Analyze the expression data
    const analysis = analyzeExpressions(expressionData);

    // Generate AI feedback based on the analysis
    const googleApiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const vertexConfigured = process.env.GOOGLE_VERTEX_PROJECT && process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY;
    const useGoogleAI = !!googleApiKey;
    const model = useGoogleAI ? google("gemini-2.0-flash") : vertex("gemini-2.0-flash");
    
    // Language instructions for feedback generation
    const languageInstructions: Record<string, string> = {
      "en-US": "Provide the feedback in English.",
      "hi-IN": "प्रतिक्रिया हिंदी में दें।",
      "es-ES": "Proporciona los comentarios en español.",
      "fr-FR": "Fournissez les commentaires en français.",
      "de-DE": "Geben Sie das Feedback auf Deutsch.",
      "ja-JP": "日本語でフィードバックを提供してください。",
      "ko-KR": "한국어로 피드백을 제공하세요.",
      "zh-CN": "请用中文提供反馈。",
      "pt-BR": "Forneça o feedback em português.",
      "ru-RU": "Предоставьте отзыв на русском языке.",
      "ar-SA": "قدم التعليقات باللغة العربية.",
      "it-IT": "Fornisci il feedback in italiano.",
    };
    
    const languageInstruction = languageInstructions[language] || languageInstructions["en-US"];
    
    const { text } = await generateText({
      model,
      maxRetries: 0, // Disable SDK internal retries to save API quota
      prompt: `You are analyzing facial expressions and body language from an interview recording. ${languageInstruction}
      
Here are the statistics:
- Total samples analyzed: ${analysis.totalSamples}
- Face detected: ${analysis.faceDetectionRate.toFixed(1)}% of the time
- Eye contact (looking at camera): ${analysis.eyeContactPercentage.toFixed(1)}% of the time
- Average engagement score: ${analysis.avgEngagementScore.toFixed(1)}/100
- Confidence score: ${analysis.confidenceScore}/10
- Emotional stability: ${analysis.emotionalStability.toFixed(1)}/10
- Head stability (facing forward): ${analysis.headStability.toFixed(1)}%
- Blink rate: ${analysis.blinkRate.toFixed(1)} per minute ${analysis.blinkRate > 20 ? '(high - possible nervousness)' : analysis.blinkRate < 10 ? '(low - good composure)' : '(normal)'}

Dominant expressions observed:
${analysis.dominantExpressions.map((exp, idx) => `${idx + 1}. ${exp.expression}: ${exp.percentage.toFixed(1)}%`).join('\n')}

Please provide:
1. A brief assessment of the candidate's confidence and composure (2-3 sentences)
2. Feedback on their non-verbal communication and body language (2-3 sentences)
3. One specific suggestion for improvement (1-2 sentences)

Keep the tone professional, constructive, and encouraging.`,
    });

    return NextResponse.json({
      success: true,
      feedback: {
        confidenceScore: analysis.confidenceScore,
        eyeContactPercentage: analysis.eyeContactPercentage,
        emotionalStability: analysis.emotionalStability,
        dominantExpressions: analysis.dominantExpressions.map((e) => e.expression),
        feedback: text,
      },
    });
  } catch (error) {
    console.error("Error analyzing expressions:", error);
    return NextResponse.json(
      { error: "Failed to analyze expressions" },
      { status: 500 }
    );
  }
}

function analyzeExpressions(data: ExpressionData[]) {
  const totalSamples = data.length;
  
  // Calculate face detection rate
  const faceDetectedCount = data.filter((d) => d.faceDetected).length;
  const faceDetectionRate = (faceDetectedCount / totalSamples) * 100;

  // Calculate eye contact percentage (only when face is detected)
  const validSamples = data.filter((d) => d.faceDetected);
  const eyeContactCount = validSamples.filter((d) => d.lookingAtCamera).length;
  const eyeContactPercentage = validSamples.length > 0 
    ? (eyeContactCount / validSamples.length) * 100 
    : 0;

  // Calculate average engagement score
  const engagementScores = validSamples
    .filter((d) => d.engagementScore !== undefined)
    .map((d) => d.engagementScore!);
  const avgEngagementScore = engagementScores.length > 0
    ? engagementScores.reduce((sum, score) => sum + score, 0) / engagementScores.length
    : 0;

  // Calculate blink rate (blinks per minute)
  const blinkCount = data.filter((d) => d.blinkDetected).length;
  const durationMinutes = (data[data.length - 1].timestamp - data[0].timestamp) / 60000;
  const blinkRate = durationMinutes > 0 ? blinkCount / durationMinutes : 0;

  // Analyze head pose stability
  const headPoseData = validSamples.filter((d) => d.headPose);
  const avgYaw = headPoseData.reduce((sum, d) => sum + Math.abs(d.headPose!.yaw), 0) / headPoseData.length;
  const avgPitch = headPoseData.reduce((sum, d) => sum + Math.abs(d.headPose!.pitch), 0) / headPoseData.length;
  const headStability = Math.max(0, 100 - (avgYaw + avgPitch) / 2);

  // Aggregate expressions
  const expressionTotals: Record<string, number> = {
    neutral: 0,
    happy: 0,
    sad: 0,
    angry: 0,
    fearful: 0,
    disgusted: 0,
    surprised: 0,
  };

  validSamples.forEach((sample) => {
    Object.keys(sample.expressions).forEach((key) => {
      expressionTotals[key] += sample.expressions[key as keyof typeof sample.expressions];
    });
  });

  // Calculate average expressions and identify dominant ones
  const avgExpressions = Object.keys(expressionTotals).map((key) => ({
    expression: key,
    average: validSamples.length > 0 ? expressionTotals[key] / validSamples.length : 0,
    percentage: validSamples.length > 0 ? (expressionTotals[key] / validSamples.length) * 100 : 0,
  }));

  const dominantExpressions = avgExpressions
    .sort((a, b) => b.average - a.average)
    .slice(0, 3);

  // Calculate emotional stability (lower variance in expressions = more stable)
  const expressionVariances = Object.keys(expressionTotals).map((key) => {
    const values = validSamples.map((s) => s.expressions[key as keyof typeof s.expressions]);
    const mean = values.reduce((sum, val) => sum + val, 0) / values.length;
    const variance = values.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / values.length;
    return variance;
  });
  
  const avgVariance = expressionVariances.reduce((sum, v) => sum + v, 0) / expressionVariances.length;
  const emotionalStability = Math.max(0, Math.min(10, 10 - (avgVariance * 50))); // Scale to 0-10

  // Calculate confidence score based on multiple factors
  const positiveExpressions = (expressionTotals.happy + expressionTotals.neutral) / validSamples.length;
  
  const confidenceScore = Math.round(
    Math.min(10, 
      (faceDetectionRate / 10) * 0.2 + // 20% weight on face presence
      (eyeContactPercentage / 10) * 0.3 + // 30% weight on eye contact
      (positiveExpressions * 10) * 0.3 + // 30% weight on positive expressions
      emotionalStability * 0.2 // 20% weight on stability
    )
  );

  return {
    totalSamples,
    faceDetectionRate,
    eyeContactPercentage,
    emotionalStability,
    dominantExpressions,
    confidenceScore,
    avgEngagementScore,
    blinkRate,
    headStability,
  };
}
