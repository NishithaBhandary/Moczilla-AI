"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import * as faceapi from "@vladmandic/face-api";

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

interface FaceAnalysisProps {
  isActive: boolean;
  onDataCollected?: (data: ExpressionData[]) => void;
}

const FaceAnalysis = ({ isActive, onDataCollected }: FaceAnalysisProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isModelLoaded, setIsModelLoaded] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const expressionDataRef = useRef<ExpressionData[]>([]);
  const detectionIntervalRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [currentExpression, setCurrentExpression] = useState<string>("");
  const [expressionConfidence, setExpressionConfidence] = useState<number>(0);
  const [engagementScore, setEngagementScore] = useState<number>(0);
  const [isLookingAtCamera, setIsLookingAtCamera] = useState<boolean>(false);
  const lastBlinkTimeRef = useRef<number>(0);
  const blinkCountRef = useRef<number>(0);

  // Load face-api models
  useEffect(() => {
    const loadModels = async () => {
      try {
        const MODEL_URL = "/models";
        // Load SSD MobileNet for better accuracy instead of Tiny detector
        await Promise.all([
          faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
          faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL),
        ]);
        setIsModelLoaded(true);
        console.log("✓ Face detection models loaded successfully");
      } catch (err) {
        console.error("Error loading face-api models:", err);
        setError("Failed to load face detection models. Please refresh the page.");
      }
    };

    loadModels();
  }, []);

  // Start/stop video stream
  useEffect(() => {
    if (!isActive || !isModelLoaded) return;

    const startVideo = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            facingMode: "user",
          },
        });

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          streamRef.current = stream;
          setIsVideoReady(true);
        }
      } catch (err) {
        console.error("Error accessing camera:", err);
        setError("Failed to access camera. Please allow camera permissions.");
      }
    };

    startVideo();

    return () => {
      // Cleanup: stop video stream
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      setIsVideoReady(false);
    };
  }, [isActive, isModelLoaded]);

  // Analyze facial expressions periodically
  const analyzeExpression = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current || !isVideoReady) return;

    try {
      // Use SSD MobileNet with lower minConfidence for better detection
      const detections = await faceapi
        .detectSingleFace(videoRef.current, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
        .withFaceLandmarks()
        .withFaceExpressions();

      const canvas = canvasRef.current;
      const displaySize = {
        width: videoRef.current.videoWidth,
        height: videoRef.current.videoHeight,
      };
      faceapi.matchDimensions(canvas, displaySize);
      
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }

      if (detections) {
        const resizedDetections = faceapi.resizeResults(detections, displaySize);
        
        if (ctx) {
          // Draw face box with better styling
          const box = resizedDetections.detection.box;
          ctx.strokeStyle = "#4ade80"; // green
          ctx.lineWidth = 3;
          ctx.strokeRect(box.x, box.y, box.width, box.height);
          
          // Draw landmarks with improved styling
          const landmarks = resizedDetections.landmarks.positions;
          ctx.fillStyle = "#60a5fa"; // blue
          landmarks.forEach((point: { x: number; y: number }) => {
            ctx.beginPath();
            ctx.arc(point.x, point.y, 2, 0, 2 * Math.PI);
            ctx.fill();
          });
        }

        // Enhanced eye contact detection with head pose estimation
        const landmarks = detections.landmarks;
        const nose = landmarks.getNose();
        const leftEye = landmarks.getLeftEye();
        const rightEye = landmarks.getRightEye();

        // Calculate head pose (yaw, pitch, roll)
        const eyeDistance = Math.abs(leftEye[0].x - rightEye[0].x);
        const noseX = nose[3].x; // tip of nose
        const faceCenterX = (leftEye[0].x + rightEye[0].x) / 2;
        const faceCenterY = (leftEye[0].y + rightEye[0].y) / 2;
        const noseY = nose[3].y;
        
        // Yaw (left-right rotation)
        const yaw = ((noseX - faceCenterX) / eyeDistance) * 100;
        // Pitch (up-down tilt)
        const pitch = ((noseY - faceCenterY) / eyeDistance) * 100;
        // Roll (tilt angle)
        const eyeSlope = (rightEye[0].y - leftEye[0].y) / (rightEye[0].x - leftEye[0].x);
        const roll = Math.atan(eyeSlope) * (180 / Math.PI);
        
        const lookingAtCamera = Math.abs(yaw) < 15 && Math.abs(pitch) < 20;
        setIsLookingAtCamera(lookingAtCamera);

        // Blink detection (simplified - checking eye aspect ratio)
        const leftEyeHeight = Math.abs(leftEye[1].y - leftEye[5].y);
        const rightEyeHeight = Math.abs(rightEye[1].y - rightEye[5].y);
        const avgEyeHeight = (leftEyeHeight + rightEyeHeight) / 2;
        const eyeAspectRatio = avgEyeHeight / eyeDistance;
        const blinkDetected = eyeAspectRatio < 0.15;
        
        if (blinkDetected && Date.now() - lastBlinkTimeRef.current > 300) {
          blinkCountRef.current += 1;
          lastBlinkTimeRef.current = Date.now();
        }

        // Get dominant expression
        const expressions = detections.expressions;
        const expressionArray = [
          { name: "neutral", value: expressions.neutral },
          { name: "happy", value: expressions.happy },
          { name: "sad", value: expressions.sad },
          { name: "angry", value: expressions.angry },
          { name: "fearful", value: expressions.fearful },
          { name: "disgusted", value: expressions.disgusted },
          { name: "surprised", value: expressions.surprised },
        ];
        const dominant = expressionArray.reduce((prev, current) =>
          current.value > prev.value ? current : prev
        );
        
        setCurrentExpression(dominant.name);
        setExpressionConfidence(Math.round(dominant.value * 100));

        // Calculate engagement score
        const positiveEngagement = 
          (lookingAtCamera ? 30 : 0) + 
          (expressions.neutral * 20) +
          (expressions.happy * 30) +
          (Math.abs(yaw) < 20 ? 10 : 0) +
          (Math.abs(pitch) < 25 ? 10 : 0);
        
        const negativeEngagement =
          (expressions.sad * 15) +
          (expressions.angry * 20) +
          (expressions.fearful * 15) +
          (!lookingAtCamera ? 20 : 0);
        
        const finalEngagement = Math.max(0, Math.min(100, positiveEngagement - negativeEngagement));
        setEngagementScore(Math.round(finalEngagement));

        // Collect expression data
        const data: ExpressionData = {
          timestamp: Date.now(),
          expressions: {
            neutral: expressions.neutral,
            happy: expressions.happy,
            sad: expressions.sad,
            angry: expressions.angry,
            fearful: expressions.fearful,
            disgusted: expressions.disgusted,
            surprised: expressions.surprised,
          },
          faceDetected: true,
          lookingAtCamera,
          headPose: { pitch, yaw, roll },
          blinkDetected,
          engagementScore: finalEngagement,
        };

        expressionDataRef.current.push(data);
      } else {
        // No face detected
        setCurrentExpression("");
        setExpressionConfidence(0);
        setEngagementScore(0);
        setIsLookingAtCamera(false);
        
        expressionDataRef.current.push({
          timestamp: Date.now(),
          expressions: {
            neutral: 0,
            happy: 0,
            sad: 0,
            angry: 0,
            fearful: 0,
            disgusted: 0,
            surprised: 0,
          },
          faceDetected: false,
          lookingAtCamera: false,
        });
      }
    } catch (err) {
      console.error("Error analyzing face:", err);
      if (err instanceof Error) {
        setError(`Analysis error: ${err.message}`);
      }
    }
  }, [isVideoReady]);

  // Run detection at regular intervals when active
  useEffect(() => {
    if (!isActive || !isModelLoaded || !isVideoReady) {
      if (detectionIntervalRef.current) {
        window.clearInterval(detectionIntervalRef.current);
        detectionIntervalRef.current = null;
      }
      return;
    }

    // Analyze every 1 second for more responsive feedback
    detectionIntervalRef.current = window.setInterval(() => {
      analyzeExpression();
    }, 1000) as unknown as number;

    return () => {
      if (detectionIntervalRef.current) {
        window.clearInterval(detectionIntervalRef.current);
        detectionIntervalRef.current = null;
      }
    };
  }, [isActive, isModelLoaded, isVideoReady, analyzeExpression]);

  // Send collected data when interview ends
  useEffect(() => {
    if (!isActive && expressionDataRef.current.length > 0 && onDataCollected) {
      onDataCollected([...expressionDataRef.current]);
      expressionDataRef.current = [];
    }
  }, [isActive, onDataCollected]);

  if (!isActive) return null;

  return (
    <div className="relative w-full h-full flex items-center justify-center">
      <div className="relative w-full h-full">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className="rounded-2xl w-full h-full object-cover"
          onLoadedMetadata={() => setIsVideoReady(true)}
        />
        <canvas
          ref={canvasRef}
          className="absolute top-0 left-0 rounded-2xl w-full h-full pointer-events-none"
        />
        
        {/* Real-time stats overlay */}
        {isModelLoaded && isVideoReady && (
          <div className="absolute top-2 left-2 right-2 flex flex-col gap-1">
            {/* Engagement Score */}
            {engagementScore > 0 && (
              <div className="bg-black/70 px-3 py-2 rounded-lg backdrop-blur-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-gray-300">Engagement</span>
                  <div className="flex items-center gap-2">
                    <div className="w-20 h-2 bg-gray-700 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          engagementScore >= 70 ? 'bg-green-500' :
                          engagementScore >= 40 ? 'bg-yellow-500' : 'bg-red-500'
                        }`}
                        style={{ width: `${engagementScore}%` }}
                      />
                    </div>
                    <span className="text-xs font-bold text-white w-8">{engagementScore}%</span>
                  </div>
                </div>
              </div>
            )}
            
            {/* Current Expression */}
            {currentExpression && (
              <div className="bg-black/70 px-3 py-2 rounded-lg backdrop-blur-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-gray-300">Expression</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-white capitalize">
                      {currentExpression}
                    </span>
                    <span className="text-xs text-gray-400">
                      ({expressionConfidence}%)
                    </span>
                  </div>
                </div>
              </div>
            )}
            
            {/* Eye Contact Indicator */}
            <div className="bg-black/70 px-3 py-2 rounded-lg backdrop-blur-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-gray-300">Eye Contact</span>
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${isLookingAtCamera ? 'bg-green-500 animate-pulse' : 'bg-gray-500'}`} />
                  <span className="text-xs font-semibold text-white">
                    {isLookingAtCamera ? 'Good' : 'Look at camera'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
        
        {/* Status indicator overlay */}
        <div className="absolute bottom-2 left-2 right-2 flex flex-col gap-1">
          {error && (
            <div className="text-xs text-red-400 bg-red-900/70 px-3 py-2 rounded-lg backdrop-blur-sm">
              {error}
            </div>
          )}
          {!isModelLoaded && (
            <div className="text-xs text-yellow-400 bg-yellow-900/70 px-3 py-2 rounded-lg backdrop-blur-sm animate-pulse">
              ⏳ Loading detection models...
            </div>
          )}
          {isModelLoaded && !isVideoReady && (
            <div className="text-xs text-blue-400 bg-blue-900/70 px-3 py-2 rounded-lg backdrop-blur-sm animate-pulse">
              📹 Initializing camera...
            </div>
          )}
          {isModelLoaded && isVideoReady && (
            <div className="text-xs text-green-400 bg-green-900/70 px-3 py-2 rounded-lg backdrop-blur-sm flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
              <span>✓ Active - Analyzing your expressions</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default FaceAnalysis;
