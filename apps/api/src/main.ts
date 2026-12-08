import dotenv from "dotenv";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import type { ApiError, HealthResponse } from "@fena/shared";

dotenv.config({ path: new URL("../../.env", import.meta.url) });

const app = express();
const port = Number(process.env.API_PORT ?? 3001);

app.use(cors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json());

app.get("/health", (_request, response) => {
  const body: HealthResponse = {
    status: "ok",
    service: "api",
    timestamp: new Date().toISOString(),
  };
  response.json(body);
});

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  const body: ApiError = {
    error: {
      code: "INTERNAL_ERROR",
      message: error instanceof Error ? error.message : "Unexpected error",
    },
  };
  response.status(500).json(body);
});

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
