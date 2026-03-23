import dayjs from "dayjs";
import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";

import {
  getFeedbackByInterviewId,
  getInterviewById,
} from "@/lib/actions/general.action";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/actions/auth.action";

const Feedback = async ({ params }: RouteParams) => {
  const { id } = await params;
  const user = await getCurrentUser();

  const interview = await getInterviewById(id);
  if (!interview) redirect("/");

  if (!user?.id) redirect("/");
  
  const feedback = await getFeedbackByInterviewId({
    interviewId: id,
    userId: user.id,
  });

  // Provide UI-friendly fallbacks when feedback generation timed out or
  // returned empty arrays. This ensures the page doesn't render blank
  // sections and gives the user guidance to retry.
  const finalAssessmentText = feedback?.finalAssessment ?? 'Feedback not available.';
  const generationTimedOut = Boolean((feedback as { generationTimedOut?: boolean })?.generationTimedOut) || String(finalAssessmentText).toLowerCase().includes('timed out');
  const strengthsList = feedback?.strengths && feedback.strengths.length > 0 ? feedback.strengths : generationTimedOut ? [
    'Feedback generation timed out. No strengths could be extracted. Please try regenerating the feedback.'
  ] : [];
  const areasList = feedback?.areasForImprovement && feedback.areasForImprovement.length > 0 ? feedback.areasForImprovement : generationTimedOut ? [
    'Feedback generation timed out. No improvement areas were produced. Please try regenerating the feedback.'
  ] : [];

  return (
    <section className="section-feedback">
      <div className="flex flex-row justify-center">
        <h1 className="text-4xl font-semibold">
          Feedback on the Interview -{" "}
          <span className="capitalize">{interview.role}</span> Interview
        </h1>
      </div>

      <div className="flex flex-row justify-center ">
        <div className="flex flex-row gap-5">
          {/* Overall Impression */}
          <div className="flex flex-row gap-2 items-center">
            <Image src="/star.svg" width={22} height={22} alt="star" />
            <p>
              Overall Impression:{" "}
              <span className="text-primary-200 font-bold">
                {feedback?.totalScore}
              </span>
              /100
            </p>
          </div>

          {/* Date */}
          <div className="flex flex-row gap-2">
            <Image src="/calendar.svg" width={22} height={22} alt="calendar" />
            <p>
              {feedback?.createdAt
                ? dayjs(feedback.createdAt).format("MMM D, YYYY h:mm A")
                : "N/A"}
            </p>
          </div>
        </div>
      </div>

      <hr />

  <p>{finalAssessmentText}</p>

      {/* Interview Breakdown */}
      <div className="flex flex-col gap-4">
        <h2>Breakdown of the Interview:</h2>
        {feedback?.categoryScores?.map((category, index) => (
          <div key={index}>
            <p className="font-bold">
              {index + 1}. {category.name} ({category.score}/100)
            </p>
            <p>{category.comment}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        <h3>Strengths</h3>
        <ul>
          {strengthsList.map((strength, index) => (
            <li key={index}>{strength}</li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-3">
        <h3>Areas for Improvement</h3>
        <ul>
          {areasList.map((area, index) => (
            <li key={index}>{area}</li>
          ))}
        </ul>
      </div>

      {/* Expression & Confidence Analysis */}
      {feedback?.expressionFeedback && (
        <div className="flex flex-col gap-4 mt-6 p-6 bg-dark-200 rounded-lg">
          <h2 className="text-2xl font-semibold flex items-center gap-2">
            <Image src="/star.svg" width={24} height={24} alt="confidence" />
            Expression & Confidence Analysis
          </h2>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="flex flex-col gap-2 p-4 bg-dark-300 rounded-lg">
              <p className="text-sm text-gray-400">Confidence Score</p>
              <p className="text-3xl font-bold text-primary-200">
                {feedback.expressionFeedback.confidenceScore}/10
              </p>
            </div>
            
            <div className="flex flex-col gap-2 p-4 bg-dark-300 rounded-lg">
              <p className="text-sm text-gray-400">Eye Contact</p>
              <p className="text-3xl font-bold text-primary-200">
                {Math.round(feedback.expressionFeedback.eyeContactPercentage)}%
              </p>
            </div>
            
            <div className="flex flex-col gap-2 p-4 bg-dark-300 rounded-lg">
              <p className="text-sm text-gray-400">Emotional Stability</p>
              <p className="text-3xl font-bold text-primary-200">
                {feedback.expressionFeedback.emotionalStability.toFixed(1)}/10
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">Dominant Expressions</h3>
            <div className="flex flex-wrap gap-2">
              {feedback.expressionFeedback.dominantExpressions.map((expr, idx) => (
                <span 
                  key={idx} 
                  className="px-3 py-1 bg-primary-200 text-black rounded-full text-sm capitalize"
                >
                  {expr}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">Non-Verbal Communication Feedback</h3>
            <p className="text-gray-300 whitespace-pre-line">
              {feedback.expressionFeedback.feedback}
            </p>
          </div>
        </div>
      )}

      <div className="buttons">
        <Button className="btn-secondary flex-1">
          <Link href="/" className="flex w-full justify-center">
            <p className="text-sm font-semibold text-primary-200 text-center">
              Back to dashboard
            </p>
          </Link>
        </Button>

        <Button className="btn-primary flex-1">
          <Link
            href={`/interview/${id}`}
            className="flex w-full justify-center"
          >
            <p className="text-sm font-semibold text-black text-center">
              Retake Interview
            </p>
          </Link>
        </Button>
      </div>
    </section>
  );
};

export default Feedback;
