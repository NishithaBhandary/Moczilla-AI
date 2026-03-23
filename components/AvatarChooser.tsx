"use client";

import Image from 'next/image';
import { useState, useRef, useEffect } from "react";

export default function AvatarChooser({ fallback }: { fallback?: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<string>('');

  useEffect(() => {
    try {
      const img = sessionStorage.getItem('interviewProfileImage');
      if (img) setPreview(img);
    } catch (e) {
      // sessionStorage may be unavailable in some contexts
      console.warn('sessionStorage unavailable in AvatarChooser', e);
    }
  }, []);

  const handlePick = () => {
    inputRef.current?.click();
  };

  const handleKey = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      handlePick();
    }
  };

  const handleFile = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      try {
        sessionStorage.setItem('interviewProfileImage', result);
        setStatus('Selected image for interview');
      } catch (e) {
        console.warn('sessionStorage unavailable', e);
        setStatus('Selected image (not saved)');
      }
      setPreview(result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="w-10 h-10 rounded-full overflow-hidden cursor-pointer relative"
      onClick={handlePick}
      onKeyDown={handleKey}
      role="button"
      tabIndex={0}
      aria-label="Choose profile image for interview"
      title="Choose profile image for interview"
    >
      <input ref={inputRef} type="file" accept="image/*" onChange={handleFile} className="hidden" />
      {preview ? (
        <>
          <Image src={preview} alt="chosen avatar" width={40} height={40} className="object-cover" />
          <div className="absolute inset-0 bg-black/25 opacity-0 hover:opacity-100 flex items-end justify-center transition-opacity">
            <span className="text-xs text-white pb-1">Edit</span>
          </div>
        </>
      ) : (
        <>
          <Image src={fallback || '/user-avatar.png'} alt="avatar" width={40} height={40} className="object-cover" />
          <div className="absolute inset-0 bg-black/0 hover:bg-black/25 opacity-0 hover:opacity-100 flex items-end justify-center transition-opacity">
            <span className="text-xs text-white pb-1">Choose</span>
          </div>
        </>
      )}
      <span className="sr-only" aria-live="polite">{status}</span>
    </div>
  );
}
