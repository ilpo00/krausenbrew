"use client";

import dynamic from "next/dynamic";

export const LazyContinueRecipe = dynamic(() => import("./continue-recipe").then((module) => module.ContinueRecipe));
export const LazyNewRecipeButton = dynamic(() => import("./recipes/new-recipe-button").then((module) => module.NewRecipeButton));
