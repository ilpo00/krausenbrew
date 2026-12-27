"use client";

import dynamic from "next/dynamic";

export const LazySignOutButton = dynamic(() => import("./account/sign-out-button").then((module) => module.SignOutButton), { ssr: false });
