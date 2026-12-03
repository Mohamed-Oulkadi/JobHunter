"use client";

import { Toaster as SonnerToaster, type ToasterProps } from "sonner";

export function Toaster(props: ToasterProps) {
  return (
    <SonnerToaster
      richColors
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast:
            "border border-border bg-background text-foreground shadow-lg rounded-lg",
        },
      }}
      {...props}
    />
  );
}
