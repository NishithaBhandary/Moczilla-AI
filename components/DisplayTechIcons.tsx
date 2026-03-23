"use client";

import Image from "next/image";

import { cn, getTechLogos } from "@/lib/utils";

const DisplayTechIcons = ({ techStack }: TechIconProps) => {
  const techIcons = getTechLogos(techStack || []);

  return (
    <div className="flex items-center justify-between mt-4">
      {techIcons.slice(0, 3).map(({ tech, url }, index) => (
        <div
          key={tech}
          className={cn(
            "relative group bg-dark-300 rounded-full p-2 flex items-center",
            index >= 1 && "-ml-3"
          )}
        >
          <span className="tech-tooltip">{tech}</span>

          <Image
            src={url}
            alt={tech}
            width={20}
            height={20}
            className="w-5 h-5"
            onError={(e) => {
              const target = e.currentTarget as HTMLImageElement;
              target.src = '/tech.svg';
            }}
          />
        </div>
      ))}
    </div>
  );
};

export default DisplayTechIcons;
