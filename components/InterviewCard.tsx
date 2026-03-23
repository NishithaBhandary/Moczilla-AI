import dayjs from "dayjs";
import Image from "next/image";
import DisplayTechIcons from "./DisplayTechIcons";
import PreStartButton from "./PreStartButton";

import { cn, getRandomInterviewCover } from "@/lib/utils";

const InterviewCard = ({
  interviewId,
  // userId is no longer used inside the card; feedback should be passed in
  role,
  type,
  techstack,
  createdAt,
  title,
  cover,
  description,
  feedback,
}: InterviewCardProps & { feedback?: Feedback | null }) => {

  const normalizedType = /mix/gi.test(type) ? "Mixed" : type;

  const badgeColor =
    {
      Behavioral: "bg-light-400",
      Mixed: "bg-light-600",
      Technical: "bg-light-800",
    }[normalizedType] || "bg-light-600";

  const dateToFormat = feedback?.createdAt ?? createdAt ?? null;
  // Ensure we pass a primitive value to dayjs to avoid server/client differences
  const formattedDate = dateToFormat ? dayjs(String(dateToFormat)).format("MMM D, YYYY") : "—";

  return (
    <div className="card-border w-full max-w-sm min-h-80">
      <div className="card-interview p-4 flex flex-col justify-between h-full">
        <div>
          {/* Type Badge */}
          <div
            className={cn(
              "absolute top-0 right-0 w-fit px-4 py-2 rounded-bl-lg",
              badgeColor
            )}
          >
            <p className="badge-text ">{normalizedType}</p>
          </div>

          {/* Cover Image */}
          <div className="w-20 h-20">
            <Image
              src={cover ? `/covers/${cover}` : getRandomInterviewCover(String(interviewId ?? createdAt ?? title))}
              alt={title ?? 'cover-image'}
              width={80}
              height={80}
              className="rounded-full object-cover"
              loading="lazy"
            />
          </div>

          {/* Interview Role */}
          <h3 className="mt-4 text-lg font-semibold capitalize">{title ?? `${role} Interview`}</h3>

          {/* Date & Score */}
          <div className="flex flex-row gap-4 mt-3 text-sm text-muted-foreground">
            <div className="flex flex-row gap-2">
              <Image
                src="/calendar.svg"
                width={22}
                height={22}
                alt="calendar"
              />
              <p>{formattedDate}</p>
            </div>

            <div className="flex flex-row gap-2 items-center">
              <Image src="/star.svg" width={22} height={22} alt="star" />
              <p>{feedback?.totalScore || "---"}/100</p>
            </div>
          </div>

          {/* Feedback or Placeholder Text */}
          <p className="line-clamp-2 mt-4 text-sm text-slate-400">{feedback?.finalAssessment || description || "You haven't taken this interview yet. Take it now to improve your skills."}</p>
        </div>

        <div className="flex items-center justify-between mt-4">
          <DisplayTechIcons techStack={techstack} />

          <div className="flex items-center gap-2">
            <PreStartButton interviewId={interviewId!} hasFeedback={!!feedback} feedbackPath={`/interview/${interviewId}/feedback`} />
            {feedback && (
              <a href={`/interview/${interviewId}/feedback`} className="text-sm px-3 py-2 bg-background border rounded-md hover:bg-accent">
                View Feedback
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default InterviewCard;
