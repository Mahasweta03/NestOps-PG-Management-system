"use client";
import { useEffect, useRef, useState } from "react";

/** Shows the camera and reports the first QR code it sees. */
export function QrScanner({ onScan }: { onScan: (text: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const [problem, setProblem] = useState("");
  useEffect(() => { onScanRef.current = onScan; });

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;

    const start = async () => {
      if (!navigator.mediaDevices) throw new Error("unsupported"); // browsers only allow cameras on HTTPS or localhost
      const [{ default: jsQR }, camera] = await Promise.all([
        import("jsqr"),
        navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }),
      ]);
      stream = camera;
      const video = videoRef.current;
      if (stopped || !video) { camera.getTracks().forEach(track => track.stop()); return; }
      video.srcObject = camera;
      await video.play();

      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      const look = () => {
        if (stopped) return;
        if (video.videoWidth) {
          const scale = Math.min(1, 640 / video.videoWidth);
          canvas.width = Math.round(video.videoWidth * scale);
          canvas.height = Math.round(video.videoHeight * scale);
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const found = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
          if (found?.data) { stopped = true; onScanRef.current(found.data); return; }
        }
        timer = setTimeout(look, 200);
      };
      look();
    };

    start().catch(err => {
      if (stopped) return;
      setProblem(err?.name === "NotAllowedError" ? "Allow the camera in your browser, or type the 6-digit code."
        : "The camera could not be opened. Type the 6-digit code instead.");
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
    };
  }, []);

  if (problem) return <p className="text-sm text-red-700 bg-red-50 rounded-lg p-3" role="alert">{problem}</p>;
  return <video ref={videoRef} muted playsInline className="w-full aspect-square object-cover rounded-xl bg-slate-900" />;
}
