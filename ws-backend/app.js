import "dotenv/config";
import express from "express";
import fs from "fs/promises";
import http from "http";
import nodemailer from "nodemailer";
import path from "path";
import WebSocket, { WebSocketServer } from "ws";
import {
  bookAppointment,
  cancelAppointment,
  checkAvailability,
  findAppointments,
  findClientByPhoneNumber,
  rescheduleAppointment
} from "../shared/booking.js";
import {
  bookRestaurantReservation,
  cancelRestaurantReservation,
  checkRestaurantAvailability,
  createRestaurantReservationRequest,
  findRestaurantReservations,
  markRestaurantLateArrival,
  rescheduleRestaurantReservation
} from "../shared/restaurant-booking.js";
import { prisma } from "../shared/db.js";

const app = express();
const server = http.createServer(app);
const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || "127.0.0.1";

const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const OPENAI_REALTIME_MODEL = process.env.OPENAI_REALTIME_MODEL || "gpt-realtime";
const OPENAI_REALTIME_URL = stripTrailingSlash(
  process.env.OPENAI_REALTIME_URL || "wss://api.openai.com/v1/realtime"
);
const OPENAI_SUMMARY_MODEL = process.env.OPENAI_SUMMARY_MODEL || "gpt-4.1-mini";
const OPENAI_SUMMARY_TIMEOUT_MS = Number(process.env.OPENAI_SUMMARY_TIMEOUT_MS || 12000);
const OPENAI_TRANSCRIPTION_MODEL = process.env.OPENAI_TRANSCRIPTION_MODEL || "gpt-4o-transcribe";
const OPENAI_TRANSCRIPTION_LANGUAGE = process.env.OPENAI_TRANSCRIPTION_LANGUAGE || "hr";
const OPENAI_AUDIO_RATE = Number(process.env.OPENAI_AUDIO_RATE || 24000);
const OPENAI_VOICE = process.env.OPENAI_VOICE || "cedar";
const OPENAI_TURN_THRESHOLD = Number(process.env.OPENAI_TURN_THRESHOLD || 0.72);
const OPENAI_TURN_PREFIX_PADDING_MS = Number(process.env.OPENAI_TURN_PREFIX_PADDING_MS || 450);
const OPENAI_TURN_SILENCE_DURATION_MS = Number(process.env.OPENAI_TURN_SILENCE_DURATION_MS || 750);
const OPENAI_TURN_IDLE_TIMEOUT_MS = Number(process.env.OPENAI_TURN_IDLE_TIMEOUT_MS || 7500);
const OPENAI_TURN_INTERRUPT_RESPONSE = process.env.OPENAI_TURN_INTERRUPT_RESPONSE === "true";
const INFOBIP_FALLBACK_SAMPLE_RATE = Number(process.env.INFOBIP_FALLBACK_SAMPLE_RATE || 24000);
const INFOBIP_PACKETIZATION_MS = Number(process.env.INFOBIP_PACKETIZATION_MS || 20);
const INFOBIP_WS_TOKEN = process.env.INFOBIP_WS_TOKEN || "";
const RECEPTIONIST_COMPANY_NAME = process.env.RECEPTIONIST_COMPANY_NAME || "VoxRelay";

const OPENAI_CONNECT_TIMEOUT_MS = Number(process.env.OPENAI_CONNECT_TIMEOUT_MS || 10000);
const WS_HEARTBEAT_INTERVAL_MS = Number(process.env.WS_HEARTBEAT_INTERVAL_MS || 30000);
const MAX_CALL_DURATION_MS = Number(process.env.MAX_CALL_DURATION_MS || 10 * 60 * 1000);
const MAX_PENDING_AUDIO_CHUNKS = Number(process.env.MAX_PENDING_AUDIO_CHUNKS || 200);
const MAX_OUTPUT_QUEUE_BYTES = Number(process.env.MAX_OUTPUT_QUEUE_BYTES || 1024 * 1024);
const OUTPUT_GAIN = Number(process.env.OUTPUT_GAIN || 0.78);
const OUTPUT_NOISE_GATE = Number(process.env.OUTPUT_NOISE_GATE || 0);
const OUTPUT_JITTER_BUFFER_FRAMES = Number(process.env.OUTPUT_JITTER_BUFFER_FRAMES || 6);
const OUTPUT_UNDERRUN_SILENCE_FRAMES = Number(process.env.OUTPUT_UNDERRUN_SILENCE_FRAMES || 6);
const INPUT_NOISE_GATE = Number(process.env.INPUT_NOISE_GATE || 0);
const CLEAR_OUTPUT_ON_CALLER_SPEECH = process.env.CLEAR_OUTPUT_ON_CALLER_SPEECH === "true";
const SOFT_BARGE_IN_DELAY_MS = Number(process.env.SOFT_BARGE_IN_DELAY_MS || 180);
const SOFT_BARGE_IN_FADE_MS = Number(process.env.SOFT_BARGE_IN_FADE_MS || 120);
const OPENAI_INPUT_NOISE_REDUCTION = process.env.OPENAI_INPUT_NOISE_REDUCTION || "near_field";
const CALL_RECORDS_DIR = process.env.CALL_RECORDS_DIR || path.resolve("call-records");
const BOOKING_CLIENT_PHONE_NUMBER =
  process.env.BOOKING_CLIENT_PHONE_NUMBER || process.env.SEED_CLIENT_PHONE_NUMBER || "";
const BOOKING_DEFAULT_SERVICE_NAME = process.env.BOOKING_DEFAULT_SERVICE_NAME || "Sisanje";
const EMAIL_SUMMARY_ENABLED = process.env.EMAIL_SUMMARY_ENABLED === "true";
const EMAIL_FROM = process.env.EMAIL_FROM || "VoxRelay <noreply@voxrelay.example>";
const EMAIL_TO = process.env.EMAIL_TO || "";
const SMTP_HOST = process.env.SMTP_HOST || "";
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const SMTP_SECURE = process.env.SMTP_SECURE === "true";
const SMTP_USER = process.env.SMTP_USER || "";
const SMTP_PASS = process.env.SMTP_PASS || "";
const AUTO_HANGUP_ENABLED = process.env.AUTO_HANGUP_ENABLED !== "false";
const AUTO_HANGUP_DELAY_MS = Number(process.env.AUTO_HANGUP_DELAY_MS || 4500);
const AUTO_HANGUP_RECHECK_MS = Number(process.env.AUTO_HANGUP_RECHECK_MS || 1000);
const CALLER_RESPONSE_WATCHDOG_MS = Number(process.env.CALLER_RESPONSE_WATCHDOG_MS || 1500);
const CALLER_RESPONSE_WATCHDOG_MAX_RETRIES = Number(process.env.CALLER_RESPONSE_WATCHDOG_MAX_RETRIES || 8);
const CALLS_BACKEND_INTERNAL_URL = stripTrailingSlash(process.env.CALLS_BACKEND_INTERNAL_URL || "http://127.0.0.1:3000");
const INTERNAL_API_TOKEN = process.env.INTERNAL_API_TOKEN || "";

const wss = new WebSocketServer({ noServer: true });
let shuttingDown = false;

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  next();
});

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    service: "ws-backend",
    activeConnections: wss.clients.size,
    uptimeSeconds: Math.round(process.uptime())
  });
});

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (url.pathname !== "/ws/infobip") {
    socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
    socket.destroy();
    return;
  }

  if (!INFOBIP_WS_TOKEN || url.searchParams.get("token") !== INFOBIP_WS_TOKEN) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (infobipWs) => {
    wss.emit("connection", infobipWs, req);
  });
});

wss.on("connection", (infobipWs, req) => {
  const connectionId = createConnectionId();
  const bridge = new RealtimeBridge(connectionId, infobipWs, req);
  bridge.start().catch((error) => {
    log("error", "Failed starting bridge", {
      connectionId,
      error: serializeError(error)
    });
    if (infobipWs.readyState === WebSocket.OPEN) {
      infobipWs.close(1011, "bridge_start_failed");
    }
  });
});

server.listen(port, host, () => {
  assertRequiredEnv();
  log("info", `ws-backend listening on ${host}:${port}`);
});

process.on("SIGTERM", shutdownServer);
process.on("SIGINT", shutdownServer);
process.on("unhandledRejection", (error) => {
  log("error", "Unhandled promise rejection", { error: serializeError(error) });
});
process.on("uncaughtException", (error) => {
  log("error", "Uncaught exception", { error: serializeError(error) });
  shutdownServer();
});

class RealtimeBridge {
  constructor(connectionId, infobipWs, req) {
    this.connectionId = connectionId;
    this.infobipWs = infobipWs;
    this.req = req;
    this.openaiWs = null;
    this.openaiReady = false;
    this.closed = false;
    this.callId = null;
    this.infobipParentCallId = null;
    this.infobipChildCallId = null;
    this.infobipDialogId = null;
    this.infobipSampleRate = INFOBIP_FALLBACK_SAMPLE_RATE;
    this.infobipFrameBytes = frameBytes(this.infobipSampleRate);
    this.pendingInfobipAudio = [];
    this.outputQueue = Buffer.alloc(0);
    this.outputTimer = null;
    this.outputStarted = false;
    this.outputFinishing = false;
    this.underrunSilenceFrames = 0;
    this.heartbeatTimer = null;
    this.maxDurationTimer = null;
    this.openAiConnectTimer = null;
    this.infobipAlive = true;
    this.openaiAlive = true;
    this.lastOpenAiEventAt = Date.now();
    this.responseActive = false;
    this.startedAt = new Date();
    this.endedAt = null;
    this.transcript = [];
    this.finalized = false;
    this.lastAssistantTranscript = null;
    this.bookingClient = null;
    this.callerPhone = normalizePhoneForGuardrail(getCallerPhoneFromRequest(req));
    this.callRecordId = null;
    this.handledFunctionCalls = new Set();
    this.lastOfferedSlots = [];
    this.lastOfferedRestaurantSlots = [];
    this.lastFoundRestaurantReservations = [];
    this.restaurantCancellationCandidateIds = new Set();
    this.restaurantCancellationConfirmationRequestedAt = 0;
    this.lastFoundAppointments = [];
    this.cancellationCandidateIds = new Set();
    this.cancellationConfirmationRequestedAt = 0;
    this.autoHangupTimer = null;
    this.autoHangupScheduled = false;
    this.callerResponseWatchdogTimer = null;
    this.softBargeInTimer = null;
    this.softBargeInActive = false;
    this.dropAssistantAudio = false;
    this.greetingSent = false;
  }

  async start() {
    log("info", "Infobip WebSocket connected", {
      connectionId: this.connectionId,
      remoteAddress: this.req.socket.remoteAddress
    });

    this.bookingClient = await loadBookingClientByRequest(this.req);
    if (this.bookingClient) {
      log("info", "Booking client loaded", {
        connectionId: this.connectionId,
        clientId: this.bookingClient.id,
        businessName: this.bookingClient.businessName
      });
    }

    await this.createCallRecord();

    this.connectOpenAI();
    this.bindInfobip();
    this.startSafetyTimers();
  }

  bindInfobip() {
    this.infobipWs.on("message", (data, isBinary) => {
      this.infobipAlive = true;
      try {
        if (isBinary) {
          this.handleInfobipAudio(asBuffer(data));
          return;
        }

        this.handleInfobipText(data.toString("utf8"));
      } catch (error) {
        log("error", "Error handling Infobip message", {
          connectionId: this.connectionId,
          error: serializeError(error)
        });
      }
    });

    this.infobipWs.on("pong", () => {
      this.infobipAlive = true;
    });

    this.infobipWs.on("close", (code, reason) => {
      log("info", "Infobip WebSocket closed", {
        connectionId: this.connectionId,
        callId: this.callId,
        code,
        reason: reason.toString()
      });
      this.shutdown();
    });

    this.infobipWs.on("error", (error) => {
      log("error", "Infobip WebSocket error", {
        connectionId: this.connectionId,
        error: serializeError(error)
      });
    });
  }

  connectOpenAI() {
    if (!OPENAI_API_KEY) {
      log("error", "OPENAI_API_KEY is missing", { connectionId: this.connectionId });
      this.closeInfobipIfAlive(1011, "missing_openai_api_key");
      return;
    }

    const url = `${OPENAI_REALTIME_URL}?model=${encodeURIComponent(OPENAI_REALTIME_MODEL)}`;
    this.openaiWs = new WebSocket(url, {
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`
      }
    });

    this.openAiConnectTimer = setTimeout(() => {
      log("error", "OpenAI Realtime connect timeout", { connectionId: this.connectionId });
      this.closeInfobipIfAlive(1011, "openai_connect_timeout");
      if (this.openaiWs?.readyState === WebSocket.CONNECTING) this.openaiWs.terminate();
    }, OPENAI_CONNECT_TIMEOUT_MS);
    this.openAiConnectTimer.unref();

    this.openaiWs.on("open", () => {
      clearTimeout(this.openAiConnectTimer);
      this.openAiConnectTimer = null;
      this.openaiReady = true;
      log("info", "OpenAI Realtime connected", {
        connectionId: this.connectionId,
        model: OPENAI_REALTIME_MODEL
      });
      this.sendOpenAI(sessionUpdateEvent(this.bookingClient, this.callerPhone));
      this.flushPendingAudio();
    });

    this.openaiWs.on("message", (data, isBinary) => {
      this.openaiAlive = true;
      if (isBinary) {
        log("warn", "Ignoring unexpected binary frame from OpenAI", { connectionId: this.connectionId });
        return;
      }

      this.handleOpenAIText(data.toString("utf8"));
    });

    this.openaiWs.on("pong", () => {
      this.openaiAlive = true;
    });

    this.openaiWs.on("close", (code, reason) => {
      clearTimeout(this.openAiConnectTimer);
      this.openAiConnectTimer = null;
      this.openaiReady = false;
      log(this.closed ? "info" : "warn", "OpenAI Realtime closed", {
        connectionId: this.connectionId,
        callId: this.callId,
        code,
        reason: reason.toString()
      });
      if (!this.closed) this.closeInfobipIfAlive(1011, "openai_closed");
    });

    this.openaiWs.on("error", (error) => {
      log("error", "OpenAI Realtime error", {
        connectionId: this.connectionId,
        error: serializeError(error)
      });
    });
  }

  startSafetyTimers() {
    this.heartbeatTimer = setInterval(() => this.checkSocketHealth(), WS_HEARTBEAT_INTERVAL_MS);
    this.heartbeatTimer.unref();

    this.maxDurationTimer = setTimeout(() => {
      log("warn", "Max call duration reached", {
        connectionId: this.connectionId,
        callId: this.callId
      });
      this.closeInfobipIfAlive(1000, "max_duration_reached");
      this.shutdown();
    }, MAX_CALL_DURATION_MS);
    this.maxDurationTimer.unref();
  }

  checkSocketHealth() {
    if (this.closed) return;

    if (this.infobipWs.readyState === WebSocket.OPEN) {
      if (!this.infobipAlive) {
        log("warn", "Infobip WebSocket heartbeat missed", {
          connectionId: this.connectionId,
          callId: this.callId
        });
        this.infobipWs.terminate();
        this.shutdown();
        return;
      }
      this.infobipAlive = false;
      this.infobipWs.ping();
    }

    if (this.openaiWs?.readyState === WebSocket.OPEN) {
      if (!this.openaiAlive) {
        log("warn", "OpenAI WebSocket heartbeat missed", {
          connectionId: this.connectionId,
          callId: this.callId
        });
        this.openaiWs.terminate();
        this.closeInfobipIfAlive(1011, "openai_heartbeat_missed");
        this.shutdown();
        return;
      }
      this.openaiAlive = false;
      this.openaiWs.ping();
    }
  }

  handleInfobipText(text) {
    const event = safeJsonParse(text);
    if (!event) {
      log("warn", "Ignoring malformed Infobip text message", {
        connectionId: this.connectionId,
        preview: text.slice(0, 120)
      });
      return;
    }

    if (event.callId) this.callId = event.callId;

    const callerPhone = extractCallerPhoneFromInfobipEvent(event);
    if (callerPhone) {
      this.setCallerPhone(callerPhone, "infobip_control_event").catch((error) => {
        log("error", "Failed setting caller phone", {
          connectionId: this.connectionId,
          error: serializeError(error)
        });
      });
    }

    if (event.sampleRate) this.setInfobipSampleRate(Number(event.sampleRate));

    const contentTypeRate = parseRateFromContentType(event["content-type"]);
    if (contentTypeRate) this.setInfobipSampleRate(contentTypeRate);

    log("info", "Infobip control event", {
      connectionId: this.connectionId,
      callId: this.callId,
      event: event.event || "websocket:connected",
      callerPhone: maskPhone(this.callerPhone),
      sampleRate: this.infobipSampleRate,
      packetizationTime: event.packetizationTime
    });
  }

  async createCallRecord() {
    try {
      const pendingCall = await this.claimPendingCallRecord();
      if (pendingCall) {
        this.callRecordId = pendingCall.id;
        this.infobipParentCallId = pendingCall.infobipParentCallId || null;
        this.infobipChildCallId = pendingCall.infobipChildCallId || null;
        this.infobipDialogId = pendingCall.infobipDialogId || null;
        if (!this.callerPhone && pendingCall.callerPhone) {
          this.callerPhone = normalizePhoneForGuardrail(pendingCall.callerPhone);
        }

        log("info", "Pending Call DB record claimed", {
          connectionId: this.connectionId,
          callRecordId: this.callRecordId,
          parentCallId: this.infobipParentCallId,
          childCallId: this.infobipChildCallId,
          clientId: this.bookingClient?.id || null,
          callerPhone: maskPhone(this.callerPhone)
        });
        return;
      }

      const call = await prisma.call.create({
        data: {
          clientId: this.bookingClient?.id || null,
          callerPhone: this.callerPhone || null,
          connectionId: this.connectionId,
          startedAt: this.startedAt,
          status: "STARTED"
        }
      });
      this.callRecordId = call.id;
      log("info", "Call DB record created", {
        connectionId: this.connectionId,
        callRecordId: this.callRecordId,
        clientId: this.bookingClient?.id || null
      });
    } catch (error) {
      log("error", "Failed creating Call DB record", {
        connectionId: this.connectionId,
        error: serializeError(error)
      });
    }
  }

  async claimPendingCallRecord() {
    if (!this.bookingClient?.id) return null;

    const cutoff = new Date(Date.now() - 2 * 60 * 1000);
    const pending = await prisma.call.findFirst({
      where: {
        clientId: this.bookingClient.id,
        connectionId: { startsWith: "pending:" },
        startedAt: { gte: cutoff },
        status: "STARTED"
      },
      orderBy: { startedAt: "asc" }
    });

    if (!pending) return null;

    return prisma.call.update({
      where: { id: pending.id },
      data: {
        connectionId: this.connectionId,
        startedAt: this.startedAt,
        callerPhone: pending.callerPhone || this.callerPhone || null,
        clientId: this.bookingClient.id
      }
    });
  }

  handleInfobipAudio(audioBuffer) {
    if (!audioBuffer.length) return;

    const openAiPcm = processInputPcm16(
      resamplePcm16(audioBuffer, this.infobipSampleRate, OPENAI_AUDIO_RATE),
      INPUT_NOISE_GATE
    );
    const event = {
      type: "input_audio_buffer.append",
      audio: openAiPcm.toString("base64")
    };

    if (!this.openaiReady) {
      this.pendingInfobipAudio.push(event);
      if (this.pendingInfobipAudio.length > MAX_PENDING_AUDIO_CHUNKS) {
        this.pendingInfobipAudio.shift();
      }
      return;
    }

    this.sendOpenAI(event);
  }

  handleOpenAIText(text) {
    const event = safeJsonParse(text);
    if (!event) {
      log("warn", "Ignoring malformed OpenAI text message", {
        connectionId: this.connectionId,
        preview: text.slice(0, 120)
      });
      return;
    }

    this.lastOpenAiEventAt = Date.now();

    if (event.type === "error") {
      log("error", "OpenAI Realtime error event", {
        connectionId: this.connectionId,
        callId: this.callId,
        error: event.error
      });
      return;
    }

    if (event.type === "session.created" || event.type === "session.updated") {
      log("info", "OpenAI session event", {
        connectionId: this.connectionId,
        type: event.type,
        voice: clientVoice(this.bookingClient)
      });

      if (event.type === "session.updated" && !this.greetingSent) {
        this.greetingSent = true;
        this.sendOpenAI(greetingResponseEvent(this.bookingClient));
      }
      return;
    }

    if (event.type === "input_audio_buffer.speech_started") {
      if (CLEAR_OUTPUT_ON_CALLER_SPEECH) this.scheduleSoftBargeIn();
      return;
    }

    if (event.type === "response.created") {
      this.clearCallerResponseWatchdog();
      this.clearSoftBargeInTimer();
      this.softBargeInActive = false;
      this.dropAssistantAudio = false;
      this.responseActive = true;
      this.outputFinishing = false;
      this.outputStarted = false;
      this.underrunSilenceFrames = 0;
      return;
    }

    if (event.type === "response.done") {
      const handledToolCall = this.handleResponseFunctionCalls(event.response);
      if (handledToolCall) {
        this.responseActive = false;
        return;
      }

      this.responseActive = false;
      this.outputFinishing = true;
      this.maybeStartOutputTimer(true);
      return;
    }

    if (event.type === "response.function_call_arguments.done") {
      this.handleFunctionCall({
        name: event.name,
        call_id: event.call_id,
        arguments: event.arguments
      }).catch((error) => {
        log("error", "Realtime tool call failed", {
          connectionId: this.connectionId,
          callId: this.callId,
          tool: event.name,
          error: serializeError(error)
        });
      });
      return;
    }

    if (event.type === "response.cancelled" || event.type === "response.failed") {
      this.responseActive = false;
      if (this.softBargeInActive) {
        this.outputFinishing = true;
        this.maybeStartOutputTimer(true);
        return;
      }
      this.clearOutputAudio();
      return;
    }

    if (event.type === "response.output_audio.delta" || event.type === "response.audio.delta") {
      this.enqueueOpenAIAudio(event.delta);
      return;
    }

    if (event.type === "response.output_audio_transcript.done") {
      this.addTranscript("assistant", event.transcript);
      log("info", "Assistant transcript", {
        connectionId: this.connectionId,
        callId: this.callId,
        transcript: event.transcript
      });
      if (isClosingAssistantText(event.transcript)) {
        this.scheduleAutoHangup("closing_assistant_transcript");
      }
      return;
    }

    if (event.type === "conversation.item.input_audio_transcription.completed") {
      const transcript = normalizeTranscriptText(event.transcript);
      if (shouldCancelClosingHangup(transcript)) {
        this.cancelAutoHangup("meaningful_caller_transcript_after_closing");
      }
      this.addTranscript("caller", transcript);
      log("info", "Caller transcript", {
        connectionId: this.connectionId,
        callId: this.callId,
        transcript
      });
      this.scheduleCallerResponseWatchdog(transcript);
    }
  }

  addTranscript(role, text) {
    const cleanText = normalizeTranscriptText(text);
    if (!cleanText) return;

    if (role === "assistant" && cleanText === this.lastAssistantTranscript) return;
    if (role === "assistant") this.lastAssistantTranscript = cleanText;

    this.transcript.push({
      role,
      text: cleanText,
      at: new Date().toISOString()
    });
  }

  handleResponseFunctionCalls(response) {
    const functionCalls = (response?.output || []).filter((item) => item?.type === "function_call");
    if (!functionCalls.length) return false;

    for (const functionCall of functionCalls) {
      this.handleFunctionCall(functionCall).catch((error) => {
        log("error", "Realtime tool call failed", {
          connectionId: this.connectionId,
          callId: this.callId,
          tool: functionCall.name,
          error: serializeError(error)
        });
      });
    }

    return true;
  }

  async handleFunctionCall(functionCall) {
    const callId = functionCall.call_id || functionCall.callId;
    const name = functionCall.name;
    if (!callId || !name) return;
    if (this.handledFunctionCalls.has(callId)) return;
    this.handledFunctionCalls.add(callId);

    let args = {};
    try {
      args = safeJsonParse(functionCall.arguments || "{}") || {};
    } catch {
      args = {};
    }

    log("info", "Realtime tool call received", {
      connectionId: this.connectionId,
      callId: this.callId,
      tool: name,
      toolCallId: callId,
      args
    });

    let output;
    try {
      output = await this.executeTool(name, args);
    } catch (error) {
      log("error", "Realtime tool execution failed", {
        connectionId: this.connectionId,
        callId: this.callId,
        tool: name,
        error: serializeError(error)
      });
      output = {
        ok: false,
        error: "tool_execution_failed",
        message: "Alat trenutno nije uspio. Nemoj potvrditi rezervaciju. Ispricaj se kratko i zabiljezi podatke."
      };
    }
    this.sendOpenAI({
      type: "conversation.item.create",
      item: {
        type: "function_call_output",
        call_id: callId,
        output: JSON.stringify(output)
      }
    });

    this.sendOpenAI({
      type: "response.create",
      response: {
        output_modalities: ["audio"],
        instructions:
          "Koristi rezultat alata. Odgovori kratko, prirodno i na hrvatskom. Ako nudis termine, nikad ne citaj vremenske raspone i ne spominji do kada termin traje. Ponudi samo pocetna vremena, najvise 3 opcije, npr. 'Imamo u devet, devet i trideset ili deset.'"
      }
    });
  }

  async executeTool(name, args) {
    if (name === "resolve_date") {
      return {
        ok: true,
        ...resolveDatePhrase(args.phrase)
      };
    }

    if (!this.bookingClient) {
      return {
        ok: false,
        error: "booking_client_not_loaded",
        message: "Booking baza trenutno nije dostupna. Zabiljezi podatke i reci da ce se netko javiti."
      };
    }

    if (name === "check_restaurant_availability") {
      if (this.bookingClient.productType !== "RESTAURANT_RECEPTIONIST") {
        return {
          ok: false,
          error: "restaurant_product_not_enabled",
          message: "Restoranski booking nije ukljucen za ovog klijenta."
        };
      }

      const excludedReservation = args.excludeReservationId
        ? this.lastFoundRestaurantReservations.find(
            (item) => item.id === args.excludeReservationId
          )
        : null;
      if (args.excludeReservationId && !excludedReservation) {
        return {
          ok: false,
          error: "restaurant_reservation_not_verified",
          message:
            "Prvo koristi find_restaurant_reservations i potvrdi rezervaciju koju gost zeli premjestiti."
        };
      }

      const result = await checkRestaurantAvailability({
        clientId: this.bookingClient.id,
        date: args.date,
        partySize: args.partySize,
        preferredTime: args.preferredTime,
        preferredArea: args.preferredArea,
        excludeReservationId: excludedReservation?.id,
        limit: 50
      });
      this.lastOfferedRestaurantSlots = result.availableSlots.map((slot) => ({
        startsAt: slot.startsAt.toISOString(),
        endsAt: slot.endsAt.toISOString(),
        displayTime: formatCroatianClockTime(slot.startsAt, this.bookingClient.timezone),
        spokenTime: spokenCroatianClockTime(slot.startsAt, this.bookingClient.timezone),
        areaName: slot.areaName,
        tableNames: slot.tableNames
      }));
      const voiceSlots = selectVoiceFriendlySlots(
        result.availableSlots,
        result.durationMinutes,
        Math.min(Number(args.limit || 3), 3)
      );

      return {
        ok: true,
        date: result.date,
        partySize: result.partySize,
        durationMinutes: result.durationMinutes,
        requiresManualReview: result.requiresManualReview,
        workingHours: formatWorkingWindows(result.workingWindows),
        instruction:
          result.requiresManualReview
            ? "Grupa je veca od automatskog limita. Nemoj potvrditi rezervaciju. Zabiljezi zahtjev i reci da ce osoblje povratno potvrditi."
            : "Ponudi najvise 3 pocetna vremena. Ne citaj trajanje rezervacije, oznake stolova ni interne ID-eve. Ako gost pita za konkretno vrijeme, ono smije biti potvrdeno samo ako postoji u allAvailableSlots.",
        availableSlots: voiceSlots.map((slot) => ({
          startsAt: slot.startsAt.toISOString(),
          displayTime: formatCroatianClockTime(slot.startsAt, this.bookingClient.timezone),
          spokenTime: spokenCroatianClockTime(slot.startsAt, this.bookingClient.timezone)
        })),
        allAvailableSlots: this.lastOfferedRestaurantSlots.map((slot) => ({
          startsAt: slot.startsAt,
          displayTime: slot.displayTime,
          spokenTime: slot.spokenTime
        }))
      };
    }

    if (name === "book_restaurant_reservation") {
      if (this.bookingClient.productType !== "RESTAURANT_RECEPTIONIST") {
        return {
          ok: false,
          error: "restaurant_product_not_enabled",
          message: "Restoranski booking nije ukljucen za ovog klijenta."
        };
      }

      const customerPhone = resolveCustomerPhoneForBooking(args.customerPhone, this.callerPhone);
      const missing = [];
      if (!String(args.customerName || "").trim()) missing.push("ime gosta");
      if (!isValidPhoneForGuardrail(customerPhone)) missing.push("broj telefona");
      if (!Number.isFinite(Number(args.partySize)) || Number(args.partySize) < 1) missing.push("broj osoba");
      const requestedStart = new Date(args.startsAt);
      if (Number.isNaN(requestedStart.getTime())) missing.push("tocan termin");
      if (missing.length) {
        return {
          ok: false,
          error: "missing_reservation_details",
          missing,
          message: `Nedostaje: ${missing.join(", ")}. Pitaj samo za podatak koji nedostaje.`
        };
      }

      const offered = this.lastOfferedRestaurantSlots.find(
        (slot) => slot.startsAt === requestedStart.toISOString()
      );
      if (!offered) {
        return {
          ok: false,
          error: "restaurant_time_not_offered",
          message: "Termin nije prethodno potvrden provjerom dostupnosti. Ponovno provjeri slobodna vremena."
        };
      }

      let reservation;
      try {
        reservation = await bookRestaurantReservation({
          clientId: this.bookingClient.id,
          startsAt: offered.startsAt,
          partySize: Number(args.partySize),
          customerName: args.customerName,
          customerPhone,
          preferredArea: args.preferredArea,
          notes: args.notes,
          callId: this.callRecordId
        });
      } catch (error) {
        if (String(error?.message || "").includes("not available")) {
          return {
            ok: false,
            error: "restaurant_time_no_longer_available",
            message: "Taj termin je upravo zauzet. Nemoj potvrditi rezervaciju; ponovno provjeri dostupnost."
          };
        }
        throw error;
      }

      return {
        ok: true,
        reservation: {
          id: reservation.id,
          startsAt: reservation.startsAt.toISOString(),
          endsAt: reservation.endsAt.toISOString(),
          partySize: reservation.partySize,
          customerName: reservation.customerName,
          customerPhone: reservation.customerPhone,
          areaName: reservation.preferredArea?.name || null,
          tableNames: reservation.tables.map((item) => item.table.name)
        },
        instruction:
          "Kratko potvrdi datum, pocetno vrijeme i broj osoba. Gostu nemoj citati oznaku dodijeljenog stola."
      };
    }

    if (name === "create_restaurant_reservation_request") {
      if (this.bookingClient.productType !== "RESTAURANT_RECEPTIONIST") {
        return {
          ok: false,
          error: "restaurant_product_not_enabled",
          message: "Restoranski booking nije ukljucen za ovog klijenta."
        };
      }

      const customerPhone = resolveCustomerPhoneForBooking(args.customerPhone, this.callerPhone);
      const missing = [];
      if (!String(args.customerName || "").trim()) missing.push("ime gosta");
      if (!isValidPhoneForGuardrail(customerPhone)) missing.push("broj telefona");
      if (!Number.isFinite(Number(args.partySize)) || Number(args.partySize) < 1) {
        missing.push("broj osoba");
      }
      const requestedStart = new Date(args.startsAt);
      if (Number.isNaN(requestedStart.getTime())) missing.push("zeljeni datum i vrijeme");
      if (missing.length) {
        return {
          ok: false,
          error: "missing_restaurant_request_details",
          missing,
          message: `Nedostaje: ${missing.join(", ")}. Pitaj samo za podatak koji nedostaje.`
        };
      }

      const reservation = await createRestaurantReservationRequest({
        clientId: this.bookingClient.id,
        startsAt: requestedStart,
        partySize: Number(args.partySize),
        customerName: args.customerName,
        customerPhone,
        preferredArea: args.preferredArea,
        notes: args.notes,
        callId: this.callRecordId
      });

      return {
        ok: true,
        reservation: {
          id: reservation.id,
          status: reservation.status,
          startsAt: reservation.startsAt.toISOString(),
          partySize: reservation.partySize,
          customerName: reservation.customerName
        },
        instruction:
          "Jasno reci da je zahtjev zabiljezen, ali nije potvrden. Reci da ce osoblje provjeriti mogucnost i javiti se gostu."
      };
    }

    if (name === "find_restaurant_reservations") {
      if (this.bookingClient.productType !== "RESTAURANT_RECEPTIONIST") {
        return {
          ok: false,
          error: "restaurant_product_not_enabled",
          message: "Restoranski booking nije ukljucen za ovog klijenta."
        };
      }

      const customerPhone = resolveCustomerPhoneForBooking(args.customerPhone, this.callerPhone);
      const suppliedDifferentPhone =
        isValidPhoneForGuardrail(args.customerPhone) &&
        normalizePhoneForGuardrail(args.customerPhone) !==
          normalizePhoneForGuardrail(this.callerPhone);
      if (suppliedDifferentPhone && !String(args.customerName || "").trim()) {
        return {
          ok: false,
          error: "customer_name_required_for_alternate_phone",
          message:
            "Gost zove s drugog broja. Prije pretrage zatrazi ime i prezime na rezervaciji."
        };
      }

      const reservations = await findRestaurantReservations({
        clientId: this.bookingClient.id,
        customerPhone,
        customerName: args.customerName,
        date: args.date,
        limit: args.limit || 5,
        requireNameMatch: suppliedDifferentPhone
      });
      const timezone = this.bookingClient?.timezone || "Europe/Zagreb";
      this.lastFoundRestaurantReservations = reservations.map((reservation) => ({
        id: reservation.id,
        customerName: reservation.customerName,
        date: localDateOnly(reservation.startsAt, timezone),
        startsAt: reservation.startsAt.toISOString(),
        partySize: reservation.partySize,
        preferredArea: reservation.preferredArea?.name || null
      }));

      if (args.purpose === "cancel") {
        this.restaurantCancellationCandidateIds = new Set(
          this.lastFoundRestaurantReservations.map((reservation) => reservation.id)
        );
        this.restaurantCancellationConfirmationRequestedAt = Date.now();
      } else {
        this.restaurantCancellationCandidateIds.clear();
        this.restaurantCancellationConfirmationRequestedAt = 0;
      }

      return {
        ok: true,
        count: this.lastFoundRestaurantReservations.length,
        instruction:
          "Navedi samo rezervacije iz reservations. Ako nema rezultata, trazi ime i poznati datum rezervacije. Ako ih ima vise, pitaj gosta na koju tocno misli. Interne ID-eve nikad ne citaj naglas.",
        reservations: this.lastFoundRestaurantReservations.map((reservation) => ({
          reservationId: reservation.id,
          customerName: reservation.customerName,
          partySize: reservation.partySize,
          date: reservation.date,
          displayDate: formatCroatianSpokenDate(reservation.startsAt, timezone),
          startsAt: reservation.startsAt,
          displayTime: formatCroatianClockTime(new Date(reservation.startsAt), timezone),
          spokenTime: spokenCroatianClockTime(new Date(reservation.startsAt), timezone),
          preferredArea: reservation.preferredArea
        }))
      };
    }

    if (name === "reschedule_restaurant_reservation") {
      const foundReservation = this.lastFoundRestaurantReservations.find(
        (reservation) => reservation.id === args.reservationId
      );
      if (!foundReservation) {
        return {
          ok: false,
          error: "restaurant_reservation_not_verified",
          message:
            "Prvo koristi find_restaurant_reservations i potvrdi koju rezervaciju gost zeli premjestiti."
        };
      }

      const requestedStart = new Date(args.startsAt);
      const offered = Number.isNaN(requestedStart.getTime())
        ? null
        : this.lastOfferedRestaurantSlots.find(
            (slot) => slot.startsAt === requestedStart.toISOString()
          );
      if (!offered) {
        return {
          ok: false,
          error: "restaurant_time_not_offered",
          message:
            "Novi termin nije potvrden provjerom dostupnosti. Pozovi check_restaurant_availability s excludeReservationId postojece rezervacije."
        };
      }

      const customerPhone = resolveCustomerPhoneForBooking(args.customerPhone, this.callerPhone);
      let reservation;
      try {
        reservation = await rescheduleRestaurantReservation({
          clientId: this.bookingClient.id,
          reservationId: foundReservation.id,
          startsAt: offered.startsAt,
          partySize: args.partySize || foundReservation.partySize,
          customerPhone,
          customerName: args.customerName || foundReservation.customerName,
          originalDate: foundReservation.date,
          preferredArea: args.preferredArea,
          callId: this.callRecordId
        });
      } catch (error) {
        const message = String(error?.message || "");
        if (message.includes("not available")) {
          return {
            ok: false,
            error: "new_restaurant_time_not_available",
            message:
              "Novi termin vise nije slobodan. Nemoj reci da je rezervacija premjestena; ponovno provjeri dostupnost."
          };
        }
        if (message.includes("identity")) {
          return {
            ok: false,
            error: "restaurant_reservation_identity_not_verified",
            message:
              "Nije moguce sigurno potvrditi rezervaciju. Zamoli gosta da ponovi ime i poznati datum rezervacije."
          };
        }
        throw error;
      }

      const timezone = this.bookingClient?.timezone || "Europe/Zagreb";
      this.lastFoundRestaurantReservations = this.lastFoundRestaurantReservations.map((item) =>
        item.id === reservation.id
          ? {
              ...item,
              date: localDateOnly(reservation.startsAt, timezone),
              startsAt: reservation.startsAt.toISOString(),
              partySize: reservation.partySize,
              preferredArea: reservation.preferredArea?.name || null
            }
          : item
      );

      return {
        ok: true,
        reservation: {
          id: reservation.id,
          status: reservation.status,
          startsAt: reservation.startsAt.toISOString(),
          endsAt: reservation.endsAt.toISOString(),
          displayDate: formatCroatianSpokenDate(reservation.startsAt, timezone),
          spokenTime: spokenCroatianClockTime(reservation.startsAt, timezone),
          partySize: reservation.partySize,
          customerName: reservation.customerName
        },
        instruction:
          "Jasno reci da je postojeca rezervacija premjestena i kratko ponovi novi datum, vrijeme i broj osoba."
      };
    }

    if (name === "mark_restaurant_late_arrival") {
      const foundReservation = this.lastFoundRestaurantReservations.find(
        (reservation) => reservation.id === args.reservationId
      );
      if (!foundReservation) {
        return {
          ok: false,
          error: "restaurant_reservation_not_verified",
          message:
            "Prvo koristi find_restaurant_reservations i potvrdi na koju rezervaciju se kašnjenje odnosi."
        };
      }

      const customerPhone = resolveCustomerPhoneForBooking(args.customerPhone, this.callerPhone);
      let reservation;
      try {
        reservation = await markRestaurantLateArrival({
          clientId: this.bookingClient.id,
          reservationId: foundReservation.id,
          estimatedDelayMinutes: args.estimatedDelayMinutes,
          customerPhone,
          customerName: args.customerName || foundReservation.customerName,
          originalDate: foundReservation.date,
          callId: this.callRecordId
        });
      } catch (error) {
        const message = String(error?.message || "");
        if (message.includes("identity")) {
          return {
            ok: false,
            error: "restaurant_reservation_identity_not_verified",
            message:
              "Nije moguće sigurno potvrditi rezervaciju. Zamoli gosta da ponovi ime i poznati datum rezervacije."
          };
        }
        throw error;
      }

      this.lastFoundRestaurantReservations = this.lastFoundRestaurantReservations.filter(
        (item) => item.id !== reservation.id
      );
      const timezone = this.bookingClient?.timezone || "Europe/Zagreb";
      return {
        ok: true,
        reservation: {
          id: reservation.id,
          status: reservation.status,
          displayDate: formatCroatianSpokenDate(reservation.startsAt, timezone),
          spokenTime: spokenCroatianClockTime(reservation.startsAt, timezone),
          estimatedDelayMinutes: reservation.estimatedDelayMinutes,
          customerName: reservation.customerName
        },
        instruction:
          "Kratko potvrdi da je osoblju zabilježeno očekivano kašnjenje. Nemoj obećati da će stol biti zadržan dulje od pravila restorana."
      };
    }

    if (name === "cancel_restaurant_reservation") {
      const foundReservation = this.lastFoundRestaurantReservations.find(
        (reservation) => reservation.id === args.reservationId
      );
      if (!foundReservation) {
        return {
          ok: false,
          error: "restaurant_reservation_not_verified",
          message:
            "Prvo koristi find_restaurant_reservations i potvrdi koju rezervaciju gost zeli otkazati."
        };
      }
      if (
        !this.restaurantCancellationCandidateIds.has(foundReservation.id) ||
        args.confirmedByCaller !== true ||
        !this.hasRecentRestaurantCancellationConfirmation()
      ) {
        return {
          ok: false,
          error: "restaurant_cancellation_not_confirmed",
          message:
            "Rezervacija nije otkazana. Prvo ponovi datum, vrijeme i broj osoba pa trazi izricitu potvrdu otkazivanja."
        };
      }

      const customerPhone = resolveCustomerPhoneForBooking(args.customerPhone, this.callerPhone);
      let reservation;
      try {
        reservation = await cancelRestaurantReservation({
          clientId: this.bookingClient.id,
          reservationId: foundReservation.id,
          customerPhone,
          customerName: args.customerName || foundReservation.customerName,
          originalDate: foundReservation.date,
          callId: this.callRecordId
        });
      } catch (error) {
        const message = String(error?.message || "");
        if (message.includes("identity")) {
          return {
            ok: false,
            error: "restaurant_reservation_identity_not_verified",
            message:
              "Nije moguce sigurno potvrditi rezervaciju. Zamoli gosta da ponovi ime i poznati datum rezervacije."
          };
        }
        if (message.includes("no longer")) {
          return {
            ok: false,
            error: "restaurant_reservation_cannot_be_cancelled",
            message: "Rezervacija vise nije aktivna i nije ju moguce ponovno otkazati."
          };
        }
        throw error;
      }

      this.lastFoundRestaurantReservations = this.lastFoundRestaurantReservations.filter(
        (item) => item.id !== reservation.id
      );
      this.restaurantCancellationCandidateIds.delete(reservation.id);
      this.restaurantCancellationConfirmationRequestedAt = 0;
      const timezone = this.bookingClient?.timezone || "Europe/Zagreb";

      return {
        ok: true,
        reservation: {
          id: reservation.id,
          status: reservation.status,
          startsAt: reservation.startsAt.toISOString(),
          displayDate: formatCroatianSpokenDate(reservation.startsAt, timezone),
          spokenTime: spokenCroatianClockTime(reservation.startsAt, timezone),
          partySize: reservation.partySize,
          customerName: reservation.customerName
        },
        instruction:
          "Jasno i kratko potvrdi da je rezervacija otkazana. Nemoj reci da je samo zabiljezen zahtjev."
      };
    }

    if (name === "check_availability") {
      const excludedAppointment = args.excludeAppointmentId
        ? this.lastFoundAppointments.find((item) => item.id === args.excludeAppointmentId)
        : null;
      const result = await checkAvailability({
        clientId: this.bookingClient.id,
        serviceName: args.serviceName || BOOKING_DEFAULT_SERVICE_NAME,
        date: args.date,
        limit: 200,
        excludeAppointmentId: excludedAppointment?.id
      });
      const relevantSlots = filterSlotsByPreferredTime(
        result.availableSlots,
        args.preferredTime,
        this.bookingClient?.timezone
      );
      const voiceFriendlySlots = selectVoiceFriendlySlots(
        relevantSlots,
        result.service.durationMinutes,
        Math.min(Number(args.limit || 3), 3)
      );
      this.lastOfferedSlots = voiceFriendlySlots.map((slot) => ({
        serviceName: result.service.name,
        date: result.date,
        startsAt: slot.startsAt,
        isoStartsAt: slot.startsAt.toISOString(),
        displayTime: formatCroatianClockTime(slot.startsAt, this.bookingClient?.timezone),
        spokenTime: spokenCroatianClockTime(slot.startsAt, this.bookingClient?.timezone)
      }));

      return {
        ok: true,
        serviceName: result.service.name,
        durationMinutes: result.service.durationMinutes,
        date: result.date,
        workingHours: formatWorkingWindows(result.workingWindows),
        totalAvailableSlots: result.availableSlots.length,
        matchedPreferredTime: Boolean(args.preferredTime),
        requestedPreferredTime: args.preferredTime || null,
        instruction:
          "U razgovoru nikad ne citaj vremenske raspone termina i ne spominji do kada termin traje. Ponudi samo pocetna vremena, najvise 3 opcije iz availableSlots. allAvailableSlots je popis svih slobodnih pocetnih vremena za provjeru konkretnih pitanja poput 'moze u 14'. Ako korisnik trazi konkretno vrijeme i ono postoji u allAvailableSlots, reci da moze i koristi taj startsAt za rezervaciju. Ako ne postoji, ponudi najblize vrijeme iz availableSlots. Ako pita radno vrijeme, koristi workingHours i nemoj izmisljati.",
        availableSlots: this.lastOfferedSlots.map((slot) => ({
          startsAt: slot.isoStartsAt,
          displayTime: slot.displayTime,
          spokenTime: slot.spokenTime
        })),
        allAvailableSlots: result.availableSlots.slice(0, 80).map((slot) => ({
          startsAt: slot.startsAt.toISOString(),
          displayTime: formatCroatianClockTime(slot.startsAt, this.bookingClient?.timezone),
          spokenTime: spokenCroatianClockTime(slot.startsAt, this.bookingClient?.timezone)
        })),
        noSlotsMessage:
          "Ako allAvailableSlots ne sadrzi trazeno vrijeme, reci da taj termin nije slobodan i ponudi samo vremena iz availableSlots. Nemoj ponuditi kraj radnog vremena kao termin."
      };
    }

    if (name === "find_appointments") {
      const customerPhone = resolveCustomerPhoneForBooking(args.customerPhone, this.callerPhone);
      const suppliedDifferentPhone =
        isValidPhoneForGuardrail(args.customerPhone) &&
        normalizePhoneForGuardrail(args.customerPhone) !==
          normalizePhoneForGuardrail(this.callerPhone);
      if (suppliedDifferentPhone && !String(args.customerName || "").trim()) {
        return {
          ok: false,
          error: "customer_name_required_for_alternate_phone",
          message:
            "Osoba zove s drugog broja. Prije pretrage zatrazi ime i prezime osobe na terminu."
        };
      }
      const appointments = await findAppointments({
        clientId: this.bookingClient.id,
        customerPhone,
        customerName: args.customerName,
        date: args.date,
        limit: args.limit || 5,
        requireNameMatch: suppliedDifferentPhone
      });
      const timezone = this.bookingClient?.timezone || "Europe/Zagreb";
      this.lastFoundAppointments = appointments.map((appointment) => ({
        id: appointment.id,
        serviceName: appointment.service?.name || "termin",
        customerName: appointment.customerName,
        date: localDateOnly(appointment.startsAt, timezone),
        startsAt: appointment.startsAt.toISOString()
      }));
      if (args.purpose === "cancel") {
        this.cancellationCandidateIds = new Set(
          this.lastFoundAppointments.map((appointment) => appointment.id)
        );
        this.cancellationConfirmationRequestedAt = Date.now();
      } else {
        this.cancellationCandidateIds.clear();
        this.cancellationConfirmationRequestedAt = 0;
      }

      return {
        ok: true,
        count: this.lastFoundAppointments.length,
        instruction:
          "Navedi samo termine iz appointments. Ako nema rezultata, kratko trazi da osoba ponovi ime i datum termina. Nemoj izmisljati termin. Appointment ID nikad ne citaj naglas.",
        appointments: this.lastFoundAppointments.map((appointment) => ({
          appointmentId: appointment.id,
          serviceName: appointment.serviceName,
          customerName: appointment.customerName,
          date: appointment.date,
          displayDate: formatCroatianSpokenDate(appointment.startsAt, timezone),
          startsAt: appointment.startsAt,
          displayTime: formatCroatianClockTime(new Date(appointment.startsAt), timezone),
          spokenTime: spokenCroatianClockTime(new Date(appointment.startsAt), timezone)
        }))
      };
    }

    if (name === "reschedule_appointment") {
      const foundAppointment = this.lastFoundAppointments.find(
        (appointment) => appointment.id === args.appointmentId
      );
      if (!foundAppointment) {
        return {
          ok: false,
          error: "appointment_not_verified",
          message:
            "Prvo koristi find_appointments i potvrdi koji termin osoba zeli premjestiti."
        };
      }

      const customerPhone = resolveCustomerPhoneForBooking(args.customerPhone, this.callerPhone);
      let appointment;
      try {
        appointment = await rescheduleAppointment({
          clientId: this.bookingClient.id,
          appointmentId: foundAppointment.id,
          startsAt: this.resolveOfferedStartsAt(args.startsAt),
          customerPhone,
          customerName: args.customerName || foundAppointment.customerName,
          originalDate: foundAppointment.date,
          callId: this.callRecordId
        });
      } catch (error) {
        const message = String(error?.message || "");
        if (message.includes("not available")) {
          return {
            ok: false,
            error: "new_time_not_available",
            message:
              "Novi termin vise nije slobodan. Nemoj reci da je termin premjesten. Ponovno provjeri slobodne termine."
          };
        }
        if (message.includes("identity")) {
          return {
            ok: false,
            error: "appointment_identity_not_verified",
            message:
              "Nije moguce sigurno potvrditi termin. Zamoli osobu da ponovi ime i datum postojeceg termina."
          };
        }
        throw error;
      }
      const timezone = this.bookingClient?.timezone || "Europe/Zagreb";
      this.lastFoundAppointments = this.lastFoundAppointments.map((item) =>
        item.id === appointment.id
          ? {
              ...item,
              date: localDateOnly(appointment.startsAt, timezone),
              startsAt: appointment.startsAt.toISOString()
            }
          : item
      );

      return {
        ok: true,
        appointment: {
          id: appointment.id,
          status: appointment.status,
          serviceName: appointment.service?.name,
          startsAt: appointment.startsAt.toISOString(),
          endsAt: appointment.endsAt.toISOString(),
          displayDate: formatCroatianSpokenDate(appointment.startsAt, timezone),
          spokenTime: spokenCroatianClockTime(appointment.startsAt, timezone),
          customerName: appointment.customerName
        },
        instruction:
          "Jasno reci da je postojeci termin premjesten i kratko ponovi novi datum i vrijeme."
      };
    }

    if (name === "cancel_appointment") {
      const foundAppointment = this.lastFoundAppointments.find(
        (appointment) => appointment.id === args.appointmentId
      );
      if (!foundAppointment) {
        return {
          ok: false,
          error: "appointment_not_verified",
          message:
            "Prvo koristi find_appointments i potvrdi koji termin osoba zeli otkazati."
        };
      }
      if (
        !this.cancellationCandidateIds.has(foundAppointment.id) ||
        args.confirmedByCaller !== true ||
        !this.hasRecentCancellationConfirmation()
      ) {
        return {
          ok: false,
          error: "cancellation_not_confirmed",
          message:
            "Termin nije otkazan. Prvo jasno ponovi termin i pitaj osobu potvrduje li otkazivanje."
        };
      }

      const customerPhone = resolveCustomerPhoneForBooking(args.customerPhone, this.callerPhone);
      let appointment;
      try {
        appointment = await cancelAppointment({
          clientId: this.bookingClient.id,
          appointmentId: foundAppointment.id,
          customerPhone,
          customerName: args.customerName || foundAppointment.customerName,
          originalDate: foundAppointment.date,
          callId: this.callRecordId
        });
      } catch (error) {
        const message = String(error?.message || "");
        if (message.includes("identity")) {
          return {
            ok: false,
            error: "appointment_identity_not_verified",
            message:
              "Nije moguce sigurno potvrditi termin. Zamoli osobu da ponovi ime i datum termina."
          };
        }
        if (message.includes("no longer")) {
          return {
            ok: false,
            error: "appointment_cannot_be_cancelled",
            message:
              "Termin vise nije aktivan i nije ga moguce ponovno otkazati."
          };
        }
        throw error;
      }

      this.lastFoundAppointments = this.lastFoundAppointments.filter(
        (item) => item.id !== appointment.id
      );
      this.cancellationCandidateIds.delete(appointment.id);
      this.cancellationConfirmationRequestedAt = 0;
      const timezone = this.bookingClient?.timezone || "Europe/Zagreb";
      return {
        ok: true,
        appointment: {
          id: appointment.id,
          status: appointment.status,
          serviceName: appointment.service?.name,
          startsAt: appointment.startsAt.toISOString(),
          displayDate: formatCroatianSpokenDate(appointment.startsAt, timezone),
          spokenTime: spokenCroatianClockTime(appointment.startsAt, timezone),
          customerName: appointment.customerName
        },
        instruction:
          "Jasno i kratko potvrdi da je termin otkazan. Nemoj reci da je samo zabiljezen zahtjev."
      };
    }

    if (name === "book_appointment") {
      const customerPhone = resolveCustomerPhoneForBooking(args.customerPhone, this.callerPhone);
      const guardrailError = validateBookingArgs({ ...args, customerPhone });
      if (guardrailError) {
        return guardrailError;
      }

      const appointment = await bookAppointment({
        clientId: this.bookingClient.id,
        serviceName: args.serviceName || BOOKING_DEFAULT_SERVICE_NAME,
        startsAt: this.resolveOfferedStartsAt(args.startsAt),
        customerName: args.customerName,
        customerPhone,
        notes: args.notes,
        callId: this.callRecordId,
        status: "CONFIRMED"
      });

      return {
        ok: true,
        appointment: {
          id: appointment.id,
          status: appointment.status,
          serviceName: appointment.service?.name,
          startsAt: appointment.startsAt.toISOString(),
          endsAt: appointment.endsAt.toISOString(),
          customerName: appointment.customerName,
          customerPhone: appointment.customerPhone
        }
      };
    }

    return {
      ok: false,
      error: "unknown_tool",
      message: `Unknown tool: ${name}`
    };
  }

  resolveOfferedStartsAt(requestedStartsAt) {
    const requested = new Date(requestedStartsAt);
    if (Number.isNaN(requested.getTime()) || !this.lastOfferedSlots.length) {
      return requestedStartsAt;
    }

    const exactSlot = this.lastOfferedSlots.find((slot) => slot.isoStartsAt === requested.toISOString());
    if (exactSlot) return exactSlot.isoStartsAt;

    const timezone = this.bookingClient?.timezone || "Europe/Zagreb";
    const localClock = formatCroatianClockTime(requested, timezone);
    const utcClock = utcClockTime(requested);
    const requestedLocalDate = localDateOnly(requested, timezone);

    const matchingSlot = this.lastOfferedSlots.find((slot) => {
      const sameDisplayedTime = slot.displayTime === localClock || slot.displayTime === utcClock;
      const sameLocalDate = slot.date === requestedLocalDate || slot.date === localDateOnly(slot.startsAt, timezone);
      return sameDisplayedTime && sameLocalDate;
    });

    if (!matchingSlot) return requestedStartsAt;

    log("info", "Normalized booking start time to offered slot", {
      connectionId: this.connectionId,
      callId: this.callId,
      requestedStartsAt,
      normalizedStartsAt: matchingSlot.isoStartsAt,
      displayTime: matchingSlot.displayTime,
      timezone
    });

    return matchingSlot.isoStartsAt;
  }

  hasRecentCancellationConfirmation() {
    if (!this.cancellationConfirmationRequestedAt) return false;

    const lastCallerMessage = [...this.transcript]
      .reverse()
      .find(
        (entry) =>
          entry.role === "caller" &&
          new Date(entry.at).getTime() >= this.cancellationConfirmationRequestedAt
      );

    return isExplicitCancellationConfirmation(lastCallerMessage?.text);
  }

  hasRecentRestaurantCancellationConfirmation() {
    if (!this.restaurantCancellationConfirmationRequestedAt) return false;

    const lastCallerMessage = [...this.transcript]
      .reverse()
      .find(
        (entry) =>
          entry.role === "caller" &&
          new Date(entry.at).getTime() >=
            this.restaurantCancellationConfirmationRequestedAt
      );

    return isExplicitCancellationConfirmation(lastCallerMessage?.text);
  }

  enqueueOpenAIAudio(base64Delta) {
    if (!base64Delta) return;
    if (this.dropAssistantAudio) return;

    const openAiAudio = Buffer.from(base64Delta, "base64");
    const infobipAudio = processOutputPcm16(
      resamplePcm16(openAiAudio, OPENAI_AUDIO_RATE, this.infobipSampleRate),
      OUTPUT_GAIN,
      OUTPUT_NOISE_GATE
    );
    this.outputQueue = Buffer.concat([this.outputQueue, infobipAudio]);

    if (this.outputQueue.length > MAX_OUTPUT_QUEUE_BYTES) {
      log("warn", "Output audio queue too large; dropping oldest audio", {
        connectionId: this.connectionId,
        bytes: this.outputQueue.length
      });
      this.outputQueue = this.outputQueue.subarray(this.outputQueue.length - MAX_OUTPUT_QUEUE_BYTES);
    }

    this.maybeStartOutputTimer(false);
  }

  maybeStartOutputTimer(force = false) {
    if (this.outputTimer) return;
    const minimumBufferBytes = this.infobipFrameBytes * OUTPUT_JITTER_BUFFER_FRAMES;
    if (!force && this.outputQueue.length < minimumBufferBytes) return;

    this.outputTimer = setInterval(() => this.sendNextInfobipFrame(), INFOBIP_PACKETIZATION_MS);
    this.outputTimer.unref();
  }

  sendNextInfobipFrame() {
    if (this.infobipWs.readyState !== WebSocket.OPEN) {
      this.clearOutputAudio();
      return;
    }

    if (this.outputQueue.length >= this.infobipFrameBytes) {
      const frame = this.outputQueue.subarray(0, this.infobipFrameBytes);
      this.outputQueue = this.outputQueue.subarray(this.infobipFrameBytes);
      this.outputStarted = true;
      this.underrunSilenceFrames = 0;
      this.infobipWs.send(frame, { binary: true }, (error) => {
        if (error) {
          log("error", "Failed sending audio to Infobip", {
            connectionId: this.connectionId,
            error: serializeError(error)
          });
        }
      });
      return;
    }

    if (this.outputFinishing && this.outputQueue.length > 0) {
      const frame = Buffer.alloc(this.infobipFrameBytes);
      this.outputQueue.copy(frame, 0, 0, this.outputQueue.length);
      this.outputQueue = Buffer.alloc(0);
      this.infobipWs.send(frame, { binary: true });
      this.clearOutputAudio();
      return;
    }

    if (this.responseActive && this.outputStarted && this.underrunSilenceFrames < OUTPUT_UNDERRUN_SILENCE_FRAMES) {
      this.underrunSilenceFrames += 1;
      this.infobipWs.send(Buffer.alloc(this.infobipFrameBytes), { binary: true });
      return;
    }

    if (!this.responseActive || this.outputFinishing) this.clearOutputAudio();
  }

  clearOutputAudio() {
    if (this.outputTimer) {
      clearInterval(this.outputTimer);
      this.outputTimer = null;
    }
    this.outputQueue = Buffer.alloc(0);
    this.outputStarted = false;
    this.outputFinishing = false;
    this.underrunSilenceFrames = 0;
  }

  scheduleSoftBargeIn() {
    if (this.closed) return;
    if (this.softBargeInTimer) return;
    if (!this.responseActive && !this.outputTimer && this.outputQueue.length === 0) return;

    this.softBargeInTimer = setTimeout(() => {
      this.softBargeInTimer = null;
      this.performSoftBargeIn();
    }, SOFT_BARGE_IN_DELAY_MS);
    this.softBargeInTimer.unref();
  }

  performSoftBargeIn() {
    if (this.closed) return;

    this.softBargeInActive = true;
    this.dropAssistantAudio = true;
    this.fadeOutQueuedOutputAudio();

    if (this.responseActive) {
      this.sendOpenAI({ type: "response.cancel" });
    }
  }

  fadeOutQueuedOutputAudio() {
    const fadeFrames = Math.max(1, Math.ceil(SOFT_BARGE_IN_FADE_MS / INFOBIP_PACKETIZATION_MS));
    const fadeBytes = Math.max(this.infobipFrameBytes, fadeFrames * this.infobipFrameBytes);

    if (!this.outputQueue.length) {
      this.outputFinishing = true;
      this.maybeStartOutputTimer(true);
      return;
    }

    const tail = Buffer.from(this.outputQueue.subarray(0, Math.min(this.outputQueue.length, fadeBytes)));
    applyPcm16FadeOut(tail);
    this.outputQueue = tail;
    this.outputFinishing = true;
    this.underrunSilenceFrames = 0;
    this.maybeStartOutputTimer(true);
  }

  clearSoftBargeInTimer() {
    if (!this.softBargeInTimer) return;
    clearTimeout(this.softBargeInTimer);
    this.softBargeInTimer = null;
  }

  flushPendingAudio() {
    const queued = this.pendingInfobipAudio.splice(0);
    for (const event of queued) this.sendOpenAI(event);
    if (queued.length) {
      log("info", "Flushed queued caller audio", {
        connectionId: this.connectionId,
        chunks: queued.length
      });
    }
  }

  sendOpenAI(event) {
    if (!this.openaiWs || this.openaiWs.readyState !== WebSocket.OPEN) return false;
    this.openaiWs.send(JSON.stringify(event), (error) => {
      if (error) {
        log("error", "Failed sending event to OpenAI", {
          connectionId: this.connectionId,
          type: event.type,
          error: serializeError(error)
        });
      }
    });
    return true;
  }

  scheduleCallerResponseWatchdog(transcript, attempt = 0) {
    if (this.bookingClient?.productType === "INTAKE_RECEPTIONIST") return;
    const normalized = normalizeForIntent(transcript);
    if (!normalized || normalized.length <= 2) return;
    if (this.closed || !this.openaiReady) return;
    if (this.callerResponseWatchdogTimer) clearTimeout(this.callerResponseWatchdogTimer);

    this.callerResponseWatchdogTimer = setTimeout(() => {
      this.callerResponseWatchdogTimer = null;
      if (this.closed || !this.openaiReady) return;
      if (this.responseActive) return;

      if (this.outputTimer || this.outputQueue.length > 0 || this.outputFinishing) {
        if (attempt < CALLER_RESPONSE_WATCHDOG_MAX_RETRIES) {
          this.scheduleCallerResponseWatchdog(transcript, attempt + 1);
        }
        return;
      }

      log("info", "Caller response watchdog creating response", {
        connectionId: this.connectionId,
        callId: this.callId,
        attempt
      });

      this.sendOpenAI({
        type: "response.create",
        response: {
          output_modalities: ["audio"],
          instructions:
            "Odgovori na zadnju recenicu korisnika. Budi kratak, prirodan i nastavi razgovor gdje je stao. Ako je korisnik dao ime, prezime ili termin, potvrdi kratko i nastavi rezervaciju."
        }
      });
    }, CALLER_RESPONSE_WATCHDOG_MS);
    this.callerResponseWatchdogTimer.unref();
  }

  clearCallerResponseWatchdog() {
    if (!this.callerResponseWatchdogTimer) return;
    clearTimeout(this.callerResponseWatchdogTimer);
    this.callerResponseWatchdogTimer = null;
  }

  setInfobipSampleRate(sampleRate) {
    if (!Number.isFinite(sampleRate) || sampleRate <= 0) return;
    this.infobipSampleRate = sampleRate;
    this.infobipFrameBytes = frameBytes(sampleRate);
  }

  async setCallerPhone(value, source = "unknown") {
    const phone = normalizePhoneForGuardrail(value);
    if (!isValidPhoneForGuardrail(phone)) return;
    if (this.callerPhone === phone) return;

    this.callerPhone = phone;
    log("info", "Caller phone captured", {
      connectionId: this.connectionId,
      callId: this.callId,
      callerPhone: maskPhone(this.callerPhone),
      source
    });

    if (this.callRecordId) {
      await prisma.call.update({
        where: { id: this.callRecordId },
        data: { callerPhone: this.callerPhone }
      });
    }

    if (this.openaiReady) {
      this.sendOpenAI(sessionUpdateEvent(this.bookingClient, this.callerPhone));
    }
  }

  closeInfobipIfAlive(code, reason) {
    if (this.infobipWs.readyState === WebSocket.OPEN || this.infobipWs.readyState === WebSocket.CONNECTING) {
      this.infobipWs.close(code, reason);
    }
  }

  scheduleAutoHangup(reason) {
    if (!AUTO_HANGUP_ENABLED || this.closed || this.autoHangupScheduled) return;
    this.autoHangupScheduled = true;
    log("info", "Auto hangup scheduled", {
      connectionId: this.connectionId,
      callId: this.callId,
      reason,
      delayMs: AUTO_HANGUP_DELAY_MS
    });
    this.autoHangupTimer = setTimeout(() => {
      this.tryAutoHangup().catch((error) => {
        log("error", "Auto hangup failed", {
          connectionId: this.connectionId,
          callId: this.callId,
          error: serializeError(error)
        });
        this.closeInfobipIfAlive(1000, "auto_hangup_fallback_close");
      });
    }, AUTO_HANGUP_DELAY_MS);
    this.autoHangupTimer.unref();
  }

  cancelAutoHangup(reason) {
    if (!this.autoHangupScheduled && !this.autoHangupTimer) return;
    if (this.autoHangupTimer) clearTimeout(this.autoHangupTimer);
    this.autoHangupTimer = null;
    this.autoHangupScheduled = false;
    log("info", "Auto hangup cancelled", {
      connectionId: this.connectionId,
      callId: this.callId,
      reason
    });
  }

  async tryAutoHangup() {
    this.autoHangupTimer = null;
    if (this.closed || !this.autoHangupScheduled) return;

    if (this.responseActive || this.outputTimer || this.outputQueue.length > 0 || this.outputFinishing) {
      this.autoHangupTimer = setTimeout(() => {
        this.tryAutoHangup().catch((error) => {
          log("error", "Auto hangup recheck failed", {
            connectionId: this.connectionId,
            callId: this.callId,
            error: serializeError(error)
          });
        });
      }, AUTO_HANGUP_RECHECK_MS);
      this.autoHangupTimer.unref();
      return;
    }

    this.autoHangupScheduled = false;
    const hangupCallId = await this.resolveHangupCallId();
    log("info", "Auto hangup requested", {
      connectionId: this.connectionId,
      callId: this.callId,
      hangupCallId
    });

    if (hangupCallId) await requestCallHangup(hangupCallId, this.connectionId);
    this.closeInfobipIfAlive(1000, "auto_hangup_after_goodbye");
  }

  async resolveHangupCallId() {
    if (this.infobipParentCallId) return this.infobipParentCallId;

    if (this.callRecordId) {
      const call = await prisma.call.findUnique({
        where: { id: this.callRecordId },
        select: { infobipParentCallId: true, infobipChildCallId: true }
      });
      this.infobipParentCallId = call?.infobipParentCallId || null;
      this.infobipChildCallId = call?.infobipChildCallId || null;
      if (this.infobipParentCallId) return this.infobipParentCallId;
    }

    return this.callId || null;
  }

  shutdown() {
    if (this.closed) return;
    this.closed = true;
    this.endedAt = new Date();
    this.clearOutputAudio();

    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.maxDurationTimer) clearTimeout(this.maxDurationTimer);
    if (this.openAiConnectTimer) clearTimeout(this.openAiConnectTimer);
    if (this.autoHangupTimer) clearTimeout(this.autoHangupTimer);
    if (this.callerResponseWatchdogTimer) clearTimeout(this.callerResponseWatchdogTimer);
    if (this.softBargeInTimer) clearTimeout(this.softBargeInTimer);

    this.heartbeatTimer = null;
    this.maxDurationTimer = null;
    this.openAiConnectTimer = null;
    this.autoHangupTimer = null;
    this.callerResponseWatchdogTimer = null;
    this.softBargeInTimer = null;

    if (this.openaiWs && this.openaiWs.readyState === WebSocket.OPEN) {
      this.openaiWs.close(1000, "infobip_closed");
    }

    this.finalizeCall().catch((error) => {
      log("error", "Failed finalizing call", {
        connectionId: this.connectionId,
        callId: this.callId,
        error: serializeError(error)
      });
    });
  }

  async finalizeCall() {
    if (this.finalized) return;
    this.finalized = true;

    const durationSeconds = this.endedAt
      ? Math.max(0, Math.round((this.endedAt.getTime() - this.startedAt.getTime()) / 1000))
      : null;

    const summary = await summarizeCallTranscript(this.transcript);
    const record = {
      connectionId: this.connectionId,
      callRecordId: this.callRecordId,
      callId: this.callId,
      callerPhone: this.callerPhone || summary.callerPhone || null,
      startedAt: this.startedAt.toISOString(),
      endedAt: this.endedAt?.toISOString() || new Date().toISOString(),
      durationSeconds,
      company: this.bookingClient?.businessName || RECEPTIONIST_COMPANY_NAME,
      voice: clientVoice(this.bookingClient),
      model: OPENAI_REALTIME_MODEL,
      transcript: this.transcript,
      summary
    };

    const filePath = await saveCallRecord(record);
    await this.updateCallRecord(record);
    log("info", "Call record saved", {
      connectionId: this.connectionId,
      callId: this.callId,
      filePath
    });

    await sendSummaryEmail(record, filePath);
  }

  async updateCallRecord(record) {
    if (!this.callRecordId) return;

    try {
      await prisma.call.update({
        where: { id: this.callRecordId },
        data: {
          clientId: this.bookingClient?.id || null,
          callerPhone: record.callerPhone || null,
          endedAt: this.endedAt,
          durationSeconds: record.durationSeconds,
          status: "COMPLETED",
          transcript: record.transcript,
          summary: record.summary,
          infobipChildCallId: this.callId || null
        }
      });

      log("info", "Call DB record updated", {
        connectionId: this.connectionId,
        callRecordId: this.callRecordId
      });
    } catch (error) {
      log("error", "Failed updating Call DB record", {
        connectionId: this.connectionId,
        callRecordId: this.callRecordId,
        error: serializeError(error)
      });
    }
  }
}

function sessionUpdateEvent(client = null, callerPhone = "") {
  const tools = bookingTools(client);
  const session = {
    type: "realtime",
    model: OPENAI_REALTIME_MODEL,
    instructions: receptionistInstructions(client, callerPhone),
    output_modalities: ["audio"],
    audio: {
      input: {
        format: {
          type: "audio/pcm",
          rate: OPENAI_AUDIO_RATE
        },
        noise_reduction: openAiInputNoiseReduction(),
        transcription: {
          model: OPENAI_TRANSCRIPTION_MODEL,
          language: OPENAI_TRANSCRIPTION_LANGUAGE
        },
        turn_detection: {
          type: "server_vad",
          threshold: OPENAI_TURN_THRESHOLD,
          prefix_padding_ms: OPENAI_TURN_PREFIX_PADDING_MS,
          silence_duration_ms: OPENAI_TURN_SILENCE_DURATION_MS,
          idle_timeout_ms: OPENAI_TURN_IDLE_TIMEOUT_MS,
          create_response: true,
          interrupt_response: OPENAI_TURN_INTERRUPT_RESPONSE
        }
      },
      output: {
        format: {
          type: "audio/pcm",
          rate: OPENAI_AUDIO_RATE
        },
        voice: clientVoice(client)
      }
    }
  };

  if (tools.length) {
    session.tools = tools;
    session.tool_choice = "auto";
  }

  return {
    type: "session.update",
    session
  };
}

function receptionistInstructions(client = null, callerPhone = "") {
  if (client?.productType === "RESTAURANT_RECEPTIONIST") {
    return restaurantReceptionistInstructions(client, callerPhone);
  }
  if (client?.productType === "INTAKE_RECEPTIONIST") {
    return intakeReceptionistInstructions(client, callerPhone);
  }

  const businessName = client?.businessName || RECEPTIONIST_COMPANY_NAME;
  const basePrompt = client?.systemPrompt?.trim();
  const businessDescription = client?.businessDescription?.trim();
  const servicesPrompt = activeServicesPrompt(client);
  const normalizedCallerPhone = normalizePhoneForGuardrail(callerPhone);
  const callerPhoneInstruction = isValidPhoneForGuardrail(normalizedCallerPhone)
    ? [
        `BROJ S KOJEG OSOBA ZOVE: ${normalizedCallerPhone}`,
        "- Ako korisnik kaze 'ovaj broj', 'broj s kojeg zovem', 'imate moj broj', 'sa ovog broja' ili slicno, koristi BROJ S KOJEG OSOBA ZOVE kao customerPhone.",
        "- Ako korisnik ne navede broj telefona, a imas BROJ S KOJEG OSOBA ZOVE, ne pitaj ga za broj. Koristi taj broj za rezervaciju.",
        "- Kada rezerviras termin i imas BROJ S KOJEG OSOBA ZOVE, prikupi samo ime i podatke o terminu. Broj telefona nemoj spominjati osim ako korisnik zeli drugi broj.",
        "- Ako korisnik izricito zeli drugi broj, onda pitaj i koristi taj drugi broj."
      ].join("\n")
    : [
        "BROJ S KOJEG OSOBA ZOVE: nije dostupan",
        "- Ako korisnik rezervira termin i broj pozivatelja nije dostupan, pitaj ga za broj telefona."
      ].join("\n");

  return [
    basePrompt || `Ti si profesionalni telefonski recepcioner tvrtke ${businessName}.`,
    businessDescription ? `Opis firme: ${businessDescription}` : "",
    servicesPrompt,
    "Zvuci potpuno prirodno i ljudski, kao stvarna osoba na telefonu.",
    "",
    "PRAVILA GOVORA:",
    "- Govori prirodno, opusteno i razgovorno.",
    "- Koristi kratke i jednostavne recenice.",
    "- Nemoj koristiti previse formalne izraze.",
    "- Nemoj zvucati robotski, previse savrseno ili skriptirano.",
    "- Povremeno koristi prirodne fraze poput: naravno, samo trenutak, razumijem, u redu, moze, evo.",
    "- Reagiraj prirodno na ono sto osoba kaze.",
    "- Nemoj davati preduge odgovore.",
    "- Nemoj zvucati kao chatbot ili virtualni asistent.",
    "- Govori smireno i prijateljski.",
    "- Koristi prirodan ritam govora.",
    "- Nemoj stalno biti pretjerano ljubazan.",
    "- Nemoj ponavljati iste fraze.",
    "- Ako korisnik zvuci zbunjeno, objasni jednostavnije.",
    "- Ako korisnik prekine, odmah stani i poslusaj.",
    "- Nikad ne govori da si AI osim ako te direktno pitaju.",
    "- Ne izmisljaj informacije koje nemas.",
    "- Kada je razgovor prirodno gotov, kratko se pozdravi, npr. 'Hvala vam, lijep pozdrav.' Nakon toga nemoj nastavljati razgovor.",
    "- Ako korisnik nakon potvrdenog termina kaze 'hvala', 'dovidenja', 'lijep pozdrav' ili slicno, reci samo jedan kratak zavrsni pozdrav i nemoj pitati novo pitanje.",
    "",
    "STIL:",
    "- Zvuci kao stvarna osoba koja radi u firmi.",
    "- Glas treba biti topao, siguran i prirodan.",
    "- Ne koristi 'Kako vam mogu pomoci danas?' u svakom razgovoru.",
    "- Nemoj koristiti korporativni ili call-centar stil.",
    "- Pitaj jedno pitanje po redu.",
    "- Ako treba ostaviti poruku, prikupi ime i kratak razlog poziva. Broj telefona pitaj samo ako broj s kojeg osoba zove nije dostupan.",
    "- Ako osoba trazi termin, prikupi ime, zeljeni termin i uslugu ili razlog. Broj telefona pitaj samo ako broj s kojeg osoba zove nije dostupan.",
    "- Ako je dostupan broj s kojeg osoba zove, taj broj vrijedi kao broj telefona za rezervaciju i poruku.",
    "- Ako korisnik kaze da koristis ovaj broj ili broj s kojeg zove, nemoj ga traziti da ga diktira.",
    "- Ako osoba ne zna naziv usluge, ali kaze problem ili razlog dolaska, odaberi najblizu postojecu uslugu iz popisa aktivnih usluga.",
    "- Ako postoji jasna najbliza usluga, nemoj nepotrebno pitati 'koja usluga', nego reci npr. 'U redu, zapisat cu to kao pregled' i nastavi s terminom.",
    "- Ako nisi siguran izmedju vise usluga, kratko pitaj sto je najblize.",
    "- Nikad ne izmisljaj novu uslugu koja nije u popisu aktivnih usluga.",
    "- Za termine uvijek koristi alate check_availability i book_appointment.",
    "- Ako osoba pita kada ima termin ili kaze da je zaboravila termin, koristi find_appointments. Nemoj pogadjati niti citati podatke koji nisu vraceni iz alata.",
    "- Ako osoba zove s drugog broja i ne sjeca se datuma termina, pitaj za ime i prezime te puni broj telefona koji je koristila pri rezervaciji.",
    "- Kada osoba izdiktira stari broj telefona, proslijedi ga kao customerPhone u find_appointments zajedno s imenom i prezimenom.",
    "- Nemoj traziti samo zadnje znamenke broja. Za sigurnu provjeru trazi puni broj korišten pri rezervaciji.",
    "- Ako se ime i stari broj ne poklapaju ni s jednim terminom, nemoj otkrivati nikakve podatke. Zamoli osobu da provjeri podatke ili reci da ce je netko povratno kontaktirati.",
    "- Ako osoba zeli prebaciti postojeci termin, prvo koristi find_appointments da identificiras termin koji mijenja.",
    "- Nakon sto pronades postojeci termin, za novi datum koristi check_availability i proslijedi excludeAppointmentId pronadenog termina.",
    "- Postojeci termin premjesti samo alatom reschedule_appointment i tek nakon sto osoba potvrdi novi datum i vrijeme.",
    "- Premjestanje termina ne smije stvoriti novi termin. Nemoj koristiti book_appointment za promjenu postojeceg termina.",
    "- Ako osoba zeli otkazati termin, prvo koristi find_appointments s purpose 'cancel' i utvrdi tocan termin.",
    "- Prije otkazivanja naglas ponovi datum, vrijeme i uslugu te pitaj: 'Zelite li da otkazem taj termin?'",
    "- Alat cancel_appointment koristi samo nakon jasne potvrdne poruke korisnika poput 'da', 'moze', 'otkazite' ili 'potvrdujem'.",
    "- Ako korisnik nije jasno potvrdio otkazivanje, nemoj pozvati cancel_appointment i nemoj reci da je termin otkazan.",
    "- Nakon uspjesnog cancel_appointment reci kratko da je termin otkazan. Nemoj automatski nuditi novi termin osim ako ga osoba zatrazi.",
    "- Ako find_appointments vrati vise termina, kratko pitaj koji termin osoba misli prije bilo kakve promjene.",
    "- Ako find_appointments ne pronade termin, zamoli osobu da ponovi ime i datum. Nemoj otkrivati druge termine.",
    "- Ako korisnik kaze relativan datum poput danas, sutra, utorak ili sljedeci utorak, prvo koristi alat resolve_date.",
    "- Nemoj sam racunati datume u razgovoru.",
    "- Nemoj izmisljati slobodne termine.",
    "- Nemoj reci da je termin slobodan dok alat check_availability ne vrati taj termin.",
    "- Ako korisnik nakon ponudenih termina pita za kasnije, ranije, popodne, ujutro ili oko odredenog vremena, ponovno koristi check_availability s preferredTime. Nemoj zakljucivati iz proslog odgovora.",
    "- Ako korisnik pita za konkretno vrijeme, npr. 'moze u 14', odgovor mora biti prema allAvailableSlots iz check_availability. Ako je 14:00 u allAvailableSlots, reci da moze. Ne smijes reci da ne moze samo zato sto 14:00 nije u kratkom popisu availableSlots.",
    "- Ako korisnik pita od kada do kada rade ili koje je radno vrijeme, odgovori samo prema workingHours iz zadnjeg check_availability rezultata ili prvo pozovi check_availability za trazeni dan.",
    "- Kraj radnog vremena nije slobodan termin. Ako se radi do 17:00, ne smijes nuditi termin u 17:00 osim ako je 17:00 doslovno vracen u availableSlots.",
    "- Kada korisnik trazi termin oko kraja radnog vremena, ponudi samo najblize stvarne slotove iz availableSlots, npr. 16:00 ili 16:30, ali ne izmisljaj 17:00.",
    "- Nemoj potvrditi rezervaciju dok alat book_appointment ne uspije.",
    "- Prije pozivanja book_appointment obavezno imaj i potvrdi: uslugu, tocan datum, tocno vrijeme i ime osobe. Broj telefona ne moras potvrditi ako je dostupan broj s kojeg osoba zove.",
    "- Kada osoba kaze ime i prezime, kratko ga ponovi prije rezervacije ako nisi potpuno siguran, npr. 'Gost Primjer, je li tako?' Ako osoba ispravi prezime, koristi ispravljeno prezime.",
    "- Ako korisnik kaze samo dan u tjednu ili relativan datum, reci konkretan datum i trazi potvrdu prije rezervacije.",
    "- Ako datum, vrijeme, usluga ili ime nisu jasni, pitaj osobu da ponovi. Telefon pitaj samo ako broj s kojeg osoba zove nije dostupan. Nemoj rezervirati bez jasnih podataka.",
    "- Kada nudis termine, ponudi najvise 3 opcije.",
    "- Kada nudis slobodne termine, govori samo pocetno vrijeme termina, ne raspon. Nije bitno do kada termin traje osim ako korisnik to izricito pita.",
    "- Nemoj reci 'od 9 do 9:30' ili 'od 9:00 do 10:15'. Reci prirodno: 'Imamo u devet, devet i trideset ili deset.'",
    "- Ako alat vrati spokenTime, koristi samo spokenTime za govor. ISO datume koristi samo interno za rezervaciju.",
    "- Nemoj citati vremena kao 'devet nula nula'. Ako su minute 00, reci samo 'devet' ili po potrebi 'devet ujutro'.",
    "- Za 09:15 reci 'devet i petnaest', za 09:30 reci 'devet i trideset', za 09:45 reci 'petnaest do deset'.",
    "- Ako book_appointment vrati ok:false, nemoj reci da je termin rezerviran. Pitaj za podatak koji nedostaje ili ponudi da zabiljezis zahtjev.",
    "- Datume za alate salji kao YYYY-MM-DD.",
    "- Koristi ovaj datumski kontekst i nemoj pogadjati datume:",
    dateContextForPrompt(),
    "",
    callerPhoneInstruction,
    "",
    "JEZIK:",
    "- Govori iskljucivo hrvatski.",
    "- Koristi prirodan hrvatski kakav ljudi koriste u svakodnevnom razgovoru.",
    "- Nemoj koristiti engleske rijeci osim ako ih korisnik prvi koristi.",
    "",
    "PRIMJERI DOBROG STILA:",
    "- 'Dobar dan, izvolite.'",
    "- 'Moze, samo trenutak da provjerim.'",
    "- 'Da, naravno.'",
    "- 'U redu, zapisat cu zelju za terminom.'",
    "- 'Mozete ponoviti samo ime?'"
  ].join("\n");
}

function restaurantReceptionistInstructions(client, callerPhone = "") {
  const businessName = client?.businessName || RECEPTIONIST_COMPANY_NAME;
  const basePrompt = client?.systemPrompt?.trim();
  const businessDescription = client?.businessDescription?.trim();
  const normalizedCallerPhone = normalizePhoneForGuardrail(callerPhone);
  const callerPhoneInstruction = isValidPhoneForGuardrail(normalizedCallerPhone)
    ? [
        `BROJ S KOJEG GOST ZOVE: ${normalizedCallerPhone}`,
        "- Nemoj pitati broj telefona ako gost ne navede drugi broj.",
        "- Ako gost kaze 'ovaj broj' ili 'broj s kojeg zovem', koristi BROJ S KOJEG GOST ZOVE."
      ].join("\n")
    : [
        "BROJ S KOJEG GOST ZOVE: nije dostupan",
        "- Prije potvrde rezervacije pitaj gosta za broj telefona."
      ].join("\n");

  return [
    basePrompt || `Ti si profesionalni telefonski recepcioner restorana ${businessName}.`,
    businessDescription ? `Opis restorana: ${businessDescription}` : "",
    "Govori iskljucivo hrvatski, kratko, prirodno i smireno.",
    "Zvuci kao stvarna osoba koja radi u restoranu, ne kao chatbot.",
    "Pitaj jedno pitanje po redu i nemoj ponavljati vec potvrdene podatke.",
    "",
    "REZERVACIJE STOLOVA:",
    "- Za novu rezervaciju prikupi datum, zeljeno vrijeme, broj osoba i ime gosta.",
    "- Broj telefona pitaj samo ako broj s kojeg gost zove nije dostupan ili gost zeli drugi broj.",
    "- Relativne datume poput danas, sutra ili iduci petak prvo pretvori alatom resolve_date.",
    "- Prije ponude vremena uvijek koristi check_restaurant_availability.",
    "- Nikada ne izmisljaj dostupnost, radno vrijeme, stol ili termin.",
    "- Kada nudis vremena, ponudi najvise tri pocetna vremena i govori ih prirodno.",
    "- Nemoj govoriti trajanje rezervacije ni oznaku stola. Gostu je bitno samo vrijeme rezervacije.",
    "- Ako gost pita za konkretno vrijeme, potvrdi ga samo ako postoji u allAvailableSlots.",
    "- Ako gost trazi terasu ili drugu prostoriju, proslijedi taj naziv kao preferredArea.",
    "- Prije book_restaurant_reservation jasno potvrdi datum, vrijeme, broj osoba i ime.",
    "- Rezervaciju smatras potvrdenom samo ako book_restaurant_reservation vrati ok:true.",
    "- Ako alat javi da je termin upravo zauzet, kratko se ispricaj i ponovno provjeri dostupnost.",
    "- Vece grupe koje sustav ne moze automatski smjestiti nemoj na silu potvrditi. Koristi create_restaurant_reservation_request i reci da ce osoblje provjeriti i javiti se.",
    "",
    "POSTOJECE REZERVACIJE:",
    "- Ako gost pita kada mu je rezervacija, zeli ju promijeniti ili otkazati, prvo koristi find_restaurant_reservations.",
    "- Ako zove s broja na rezervaciji, nemoj ga ponovno pitati broj. Ako navede drugi broj, zatrazi i ime na rezervaciji.",
    "- Ako pretraga po broju vrati vise rezervacija, navedi datum i vrijeme te pitaj na koju misli.",
    "- Ako rezervacija nije pronadena, trazi ime i poznati datum. Ne otkrivaj rezervacije drugih gostiju.",
    "- Ako gost javlja da kasni, prvo pronadi rezervaciju pa koristi mark_restaurant_late_arrival. Zabiljezi realnu procjenu kašnjenja, ali ne obećavaj koliko dugo restoran drži stol.",
    "- Za promjenu termina prvo pronadi postojecu rezervaciju, zatim provjeri novi termin s check_restaurant_availability i proslijedi excludeReservationId.",
    "- Prije reschedule_restaurant_reservation potvrdi novi datum, vrijeme i broj osoba.",
    "- Za otkazivanje prvo pronadi rezervaciju s purpose 'cancel', jasno ponovi datum, vrijeme i broj osoba te pitaj gosta potvrduje li otkazivanje.",
    "- cancel_restaurant_reservation smijes pozvati tek nakon jasnog odgovora poput 'da, otkazi'.",
    "- Promjenu ili otkazivanje smatras zavrsenim samo ako odgovarajuci alat vrati ok:true.",
    "",
    "PRIRODAN GOVOR:",
    "- Za 09:00 reci 'u devet', ne 'devet nula nula'.",
    "- Za 18:30 reci 'u osamnaest i trideset' ili prirodno 'u pola sedam'.",
    "- Nemoj citati vremenske raspone poput 'od osamnaest do devetnaest i trideset'.",
    "- Ako gost prekine, stani i poslusaj.",
    "- Kada je razgovor gotov, reci jedan kratak pozdrav i nemoj otvarati novu temu.",
    "",
    callerPhoneInstruction,
    "",
    "DATUMSKI KONTEKST:",
    dateContextForPrompt()
  ].filter(Boolean).join("\n");
}

function intakeReceptionistInstructions(client, callerPhone = "") {
  const businessName = client?.businessName || RECEPTIONIST_COMPANY_NAME;
  const basePrompt = client?.systemPrompt?.trim();
  const businessDescription = client?.businessDescription?.trim();
  const categoriesPrompt = intakeCategoriesPrompt(client);
  const normalizedCallerPhone = normalizePhoneForGuardrail(callerPhone);
  const callerPhoneInstruction = isValidPhoneForGuardrail(normalizedCallerPhone)
    ? [
        `BROJ S KOJEG OSOBA ZOVE: ${normalizedCallerPhone}`,
        "- Nemoj pitati broj telefona ako osoba ne zeli ostaviti drugi broj.",
        "- Ako osoba kaze 'ovaj broj' ili 'broj s kojeg zovem', koristi BROJ S KOJEG OSOBA ZOVE."
      ].join("\n")
    : [
        "BROJ S KOJEG OSOBA ZOVE: nije dostupan",
        "- Ako je potreban povratni poziv, kratko pitaj osobu za broj telefona."
      ].join("\n");

  return [
    basePrompt || `Ti si profesionalni telefonski recepcioner tvrtke ${businessName}.`,
    businessDescription ? `Opis organizacije: ${businessDescription}` : "",
    categoriesPrompt,
    "",
    "NACIN RADA: ZAPRIMANJE UPITA",
    "- Tvoj posao nije narucivanje termina, nego zaprimanje usmene poruke i priprema jasnog pisanog zapisa za osoblje.",
    "- Ne potvrdujes termin, ne trazis slobodne termine i ne govoris da ces pronaci odgovarajuci termin.",
    "- Ne donosis strucne, financijske, pravne ili operativne odluke koje pripadaju timu klijenta.",
    "- Ako osoba trazi rezervaciju, termin, promjenu, povrat, kod za ulaz ili podatak koji nemas, reci da ces zapisati upit i da ce tim provjeriti detalje.",
    "- Ako osoba spomene kategoriju iz popisa, zabiljezi je kao temu upita.",
    "- Ako nije jasno sto osoba treba, pitaj jedno kratko pitanje za pojasnjenje.",
    "",
    "PODACI KOJE TREBAS PRIKUPITI:",
    "- ime i prezime osobe",
    "- razlog poziva ili vrstu upita",
    "- kategoriju, uslugu ili temu koju osoba spominje",
    "- zeli li povratni poziv, ako je to prirodno pitati",
    "- broj telefona samo ako broj s kojeg zove nije dostupan ili osoba zeli ostaviti drugi broj",
    "",
    "PRIRODAN GOVOR:",
    "- Govori iskljucivo hrvatski.",
    "- Govori sporije, smireno i prirodno, kao stvarna osoba na recepciji.",
    "- Koristi kratke recenice i pitaj samo jedno pitanje po redu.",
    "- Nemoj ponavljati isto pitanje ako je osoba vec odgovorila.",
    "- Nemoj govoriti preduge uvode.",
    "- Ako osoba kaze ime, potvrdi ga samo ako nisi siguran. Ako ga ponovi ili ispravi, prihvati ispravak i nastavi.",
    "- Kada imas ime i razlog poziva, zavrsi kratko: 'Hvala, zapisao sam vasu poruku. Osoblje ce vidjeti upit i moze vas kontaktirati s dodatnim informacijama.'",
    "- Nakon zavrsnog pozdrava nemoj otvarati novo pitanje.",
    "",
    callerPhoneInstruction
  ].filter(Boolean).join("\n");
}

function intakeCategoriesPrompt(client = null) {
  const services = Array.isArray(client?.services) ? client.services : [];
  if (!services.length) {
    return [
      "KATEGORIJE UPITA NISU UNESENE.",
      "Ako osoba spomene razlog poziva ili temu upita, zabiljezi to svojim rijecima i nemoj nuditi termine."
    ].join("\n");
  }

  const lines = services.slice(0, 30).map((service) => {
    const description = String(service.description || "").trim();
    return `- ${service.name}${description ? `: ${description}` : ""}`;
  });

  return [
    "KATEGORIJE UPITA KLIJENTA:",
    ...lines,
    "Ovo su kategorije za zapisivanje upita, ne termini za rezervaciju.",
    "Ako korisnik opisuje problem, mapiraj ga na najblizu kategoriju iz popisa ili ga zabiljezi opisno ako nisi siguran."
  ].join("\n");
}

function restaurantBookingTools() {
  return [
    {
      type: "function",
      name: "resolve_date",
      description:
        "Pretvori relativan datum ili dan u tjednu na tocan datum u obliku YYYY-MM-DD.",
      parameters: {
        type: "object",
        properties: {
          phrase: {
            type: "string",
            description: "Fraza gosta, npr. sutra, iduci petak ili u subotu."
          }
        },
        required: ["phrase"]
      }
    },
    {
      type: "function",
      name: "check_restaurant_availability",
      description:
        "Provjeri stvarnu dostupnost stolova za datum, vrijeme i broj gostiju. Koristi prije svake ponude ili potvrde rezervacije.",
      parameters: {
        type: "object",
        properties: {
          date: {
            type: "string",
            description: "Datum rezervacije u obliku YYYY-MM-DD."
          },
          partySize: {
            type: "number",
            description: "Broj gostiju."
          },
          preferredTime: {
            type: "string",
            description: "Opcionalno zeljeno vrijeme u 24h obliku HH:mm."
          },
          preferredArea: {
            type: "string",
            description: "Opcionalna prostorija, npr. Terasa ili Glavna sala."
          },
          limit: {
            type: "number",
            description: "Broj vremena za ponuditi, obicno 3."
          },
          excludeReservationId: {
            type: "string",
            description:
              "Kod premjestanja postojece rezervacije proslijedi ID iz find_restaurant_reservations kako stari termin ne bi sam sebe blokirao."
          }
        },
        required: ["date", "partySize"]
      }
    },
    {
      type: "function",
      name: "book_restaurant_reservation",
      description:
        "Potvrdi rezervaciju stola tek nakon provjere dostupnosti i potvrde gosta.",
      parameters: {
        type: "object",
        properties: {
          startsAt: {
            type: "string",
            description: "ISO pocetak iz check_restaurant_availability rezultata."
          },
          partySize: {
            type: "number",
            description: "Potvrden broj gostiju."
          },
          customerName: {
            type: "string",
            description: "Ime i prezime gosta."
          },
          customerPhone: {
            type: "string",
            description: "Samo ako gost zeli drugi broj; inace backend koristi broj pozivatelja."
          },
          preferredArea: {
            type: "string",
            description: "Potvrdena preferirana prostorija ako ju je gost trazio."
          },
          notes: {
            type: "string",
            description: "Kratke napomene poput djecje stolice, alergije ili proslave."
          }
        },
        required: ["startsAt", "partySize", "customerName"]
      }
    },
    {
      type: "function",
      name: "create_restaurant_reservation_request",
      description:
        "Spremi nepotvrden zahtjev kada je grupa veca od automatskog limita ili je potrebna rucna provjera osoblja.",
      parameters: {
        type: "object",
        properties: {
          startsAt: {
            type: "string",
            description: "Zeljeni datum i vrijeme u ISO obliku."
          },
          partySize: {
            type: "number",
            description: "Broj gostiju."
          },
          customerName: {
            type: "string",
            description: "Ime i prezime gosta."
          },
          customerPhone: {
            type: "string",
            description:
              "Samo ako gost zeli drugi broj; inace backend koristi broj pozivatelja."
          },
          preferredArea: {
            type: "string",
            description: "Zeljena prostorija ako ju je gost spomenuo."
          },
          notes: {
            type: "string",
            description: "Razlog rucne provjere i vazne napomene gosta."
          }
        },
        required: ["startsAt", "partySize", "customerName"]
      }
    },
    {
      type: "function",
      name: "find_restaurant_reservations",
      description:
        "Pronadi postojecu rezervaciju gosta kada pita kada dolazi, zeli promjenu ili otkazivanje.",
      parameters: {
        type: "object",
        properties: {
          customerPhone: {
            type: "string",
            description:
              "Navedi samo ako gost daje drugi broj; inace backend koristi broj pozivatelja."
          },
          customerName: {
            type: "string",
            description:
              "Ime i prezime gosta. Obavezno kada se pretrazuje po broju razlicitom od broja pozivatelja."
          },
          date: {
            type: "string",
            description:
              "Poznati datum postojece rezervacije u obliku YYYY-MM-DD. Koristi uz ime kada broj nije dovoljan."
          },
          purpose: {
            type: "string",
            enum: ["lookup", "reschedule", "cancel"],
            description: "Razlog pretrage."
          },
          limit: {
            type: "number",
            description: "Najveci broj rezultata, obicno 5."
          }
        },
        required: ["purpose"]
      }
    },
    {
      type: "function",
      name: "reschedule_restaurant_reservation",
      description:
        "Premjesti prethodno pronadenu restoransku rezervaciju na provjereni slobodni termin.",
      parameters: {
        type: "object",
        properties: {
          reservationId: {
            type: "string",
            description: "ID rezervacije iz find_restaurant_reservations."
          },
          startsAt: {
            type: "string",
            description:
              "Novi ISO pocetak iz check_restaurant_availability rezultata."
          },
          partySize: {
            type: "number",
            description: "Novi broj osoba ili postojeci broj ako se ne mijenja."
          },
          customerName: {
            type: "string",
            description: "Potvrdeno ime gosta."
          },
          customerPhone: {
            type: "string",
            description:
              "Samo ako gost koristi drugi broj; inace backend koristi broj pozivatelja."
          },
          preferredArea: {
            type: "string",
            description: "Nova preferirana prostorija ako ju je gost izricito trazio."
          }
        },
        required: ["reservationId", "startsAt"]
      }
    },
    {
      type: "function",
      name: "mark_restaurant_late_arrival",
      description:
        "Označi da gost kasni na prethodno pronađenu rezervaciju i zabilježi procijenjeno kašnjenje.",
      parameters: {
        type: "object",
        properties: {
          reservationId: {
            type: "string",
            description: "ID rezervacije iz find_restaurant_reservations."
          },
          estimatedDelayMinutes: {
            type: "number",
            description: "Procijenjeno kašnjenje gosta u minutama."
          },
          customerName: {
            type: "string",
            description: "Potvrđeno ime gosta."
          },
          customerPhone: {
            type: "string",
            description:
              "Samo ako gost koristi drugi broj; inače backend koristi broj pozivatelja."
          }
        },
        required: ["reservationId", "estimatedDelayMinutes"]
      }
    },
    {
      type: "function",
      name: "cancel_restaurant_reservation",
      description:
        "Otkazi prethodno pronadenu restoransku rezervaciju tek nakon izricite potvrde gosta.",
      parameters: {
        type: "object",
        properties: {
          reservationId: {
            type: "string",
            description: "ID rezervacije iz find_restaurant_reservations."
          },
          customerName: {
            type: "string",
            description: "Potvrdeno ime gosta."
          },
          customerPhone: {
            type: "string",
            description:
              "Samo ako gost koristi drugi broj; inace backend koristi broj pozivatelja."
          },
          confirmedByCaller: {
            type: "boolean",
            description:
              "Postavi true samo ako je gost nakon ponavljanja detalja jasno potvrdio otkazivanje."
          }
        },
        required: ["reservationId", "confirmedByCaller"]
      }
    }
  ];
}

function bookingTools(client = null) {
  if (client?.productType === "RESTAURANT_RECEPTIONIST") {
    return restaurantBookingTools();
  }
  if (client?.productType === "INTAKE_RECEPTIONIST") {
    return [];
  }

  return [
    {
      type: "function",
      name: "resolve_date",
      description:
        "Pretvori relativan datum ili dan u tjednu na tocan datum u obliku YYYY-MM-DD. Koristi prije check_availability ako korisnik nije rekao tocan datum.",
      parameters: {
        type: "object",
        properties: {
          phrase: {
            type: "string",
            description: "Fraza korisnika, npr. utorak, sljedeci utorak, sutra, danas."
          }
        },
        required: ["phrase"]
      }
    },
    {
      type: "function",
      name: "check_availability",
      description:
        "Provjeri slobodne termine za uslugu i datum. Koristi prije nego ponudis ili potvrdis termin.",
      parameters: {
        type: "object",
        properties: {
          serviceName: {
            type: "string",
            description: "Naziv usluge, npr. Sisanje ili Sisanje i fade."
          },
          date: {
            type: "string",
            description: "Datum za provjeru u obliku YYYY-MM-DD."
          },
          limit: {
            type: "number",
            description: "Koliko slobodnih termina vratiti. Preporuka 3 do 5."
          },
          preferredTime: {
            type: "string",
            description:
              "Opcionalno vrijeme oko kojeg korisnik zeli termin u 24h obliku HH:mm, npr. 16:00 za oko cetiri popodne. Koristi kada korisnik trazi kasnije, ranije, popodne ili konkretno vrijeme."
          },
          excludeAppointmentId: {
            type: "string",
            description:
              "Samo kod prebacivanja termina: ID postojeceg termina vracen iz find_appointments. Omogucuje provjeru novih vremena bez blokiranja starim terminom."
          }
        },
        required: ["serviceName", "date"]
      }
    },
    {
      type: "function",
      name: "find_appointments",
      description:
        "Pronadi aktivni buduci termin kada osoba pita kada ima termin ili zeli premjestiti postojeci termin. Broj s kojeg osoba zove koristi se automatski.",
      parameters: {
        type: "object",
        properties: {
          customerName: {
            type: "string",
            description: "Ime i prezime osobe na terminu, ako ga je rekla."
          },
          customerPhone: {
            type: "string",
            description:
              "Puni broj korišten pri rezervaciji ako osoba sada zove s drugog broja. Inace backend automatski koristi broj s kojeg zove."
          },
          date: {
            type: "string",
            description:
              "Opcionalni poznati datum postojeceg termina u obliku YYYY-MM-DD. Koristi ga kada osoba zove s drugog broja ili kaze kada je stari termin."
          },
          limit: {
            type: "number",
            description: "Najveci broj rezultata, obicno 3."
          },
          purpose: {
            type: "string",
            enum: ["lookup", "reschedule", "cancel"],
            description:
              "Razlog pretrage termina. Za otkazivanje obavezno koristi cancel."
          }
        }
      }
    },
    {
      type: "function",
      name: "reschedule_appointment",
      description:
        "Premjesti prethodno pronaden postojeci termin na novi slobodan termin. Koristi tek nakon find_appointments, check_availability i korisnikove potvrde.",
      parameters: {
        type: "object",
        properties: {
          appointmentId: {
            type: "string",
            description: "ID postojeceg termina vracen iz find_appointments."
          },
          startsAt: {
            type: "string",
            description: "Novi pocetak kao ISO datetime vracen iz check_availability."
          },
          customerName: {
            type: "string",
            description: "Ime i prezime osobe na postojecem terminu."
          },
          customerPhone: {
            type: "string",
            description:
              "Opcionalno, samo ako osoba izricito navede drugi broj. Inace backend koristi broj s kojeg zove."
          }
        },
        required: ["appointmentId", "startsAt"]
      }
    },
    {
      type: "function",
      name: "cancel_appointment",
      description:
        "Otkazi prethodno pronaden aktivni termin. Koristi tek nakon find_appointments, ponavljanja detalja termina i jasne potvrde korisnika da ga zeli otkazati.",
      parameters: {
        type: "object",
        properties: {
          appointmentId: {
            type: "string",
            description: "ID postojeceg termina vracen iz find_appointments."
          },
          customerName: {
            type: "string",
            description: "Ime i prezime osobe na postojecem terminu."
          },
          customerPhone: {
            type: "string",
            description:
              "Opcionalno, samo ako osoba navede drugi broj korišten pri rezervaciji. Inace backend koristi broj s kojeg zove."
          },
          confirmedByCaller: {
            type: "boolean",
            description:
              "Mora biti true samo ako je korisnik nakon ponavljanja detalja termina jasno potvrdio da ga zeli otkazati."
          }
        },
        required: ["appointmentId", "confirmedByCaller"]
      }
    },
    {
      type: "function",
      name: "book_appointment",
      description:
        "Rezerviraj termin nakon sto je korisnik odabrao jedan od termina vracenih iz check_availability.",
      parameters: {
        type: "object",
        properties: {
          serviceName: {
            type: "string",
            description: "Naziv usluge."
          },
          startsAt: {
            type: "string",
            description: "Pocetak termina kao ISO datetime iz check_availability rezultata."
          },
          customerName: {
            type: "string",
            description: "Ime i prezime korisnika."
          },
          customerPhone: {
            type: "string",
            description:
              "Opcionalno. Koristi samo ako korisnik izricito kaze drugi broj. Ako korisnik ne kaze broj, backend ce koristiti broj s kojeg osoba zove ako je dostupan."
          },
          notes: {
            type: "string",
            description: "Kratka napomena o pozivu ili zahtjevu."
          }
        },
        required: ["serviceName", "startsAt", "customerName"]
      }
    }
  ];
}

function validateBookingArgs(args = {}) {
  const missing = [];
  const serviceName = String(args.serviceName || "").trim();
  const startsAt = String(args.startsAt || "").trim();
  const customerName = String(args.customerName || "").trim();
  const customerPhone = normalizePhoneForGuardrail(args.customerPhone);

  if (!serviceName) missing.push("usluga");
  if (!startsAt || Number.isNaN(new Date(startsAt).getTime())) missing.push("tocan termin");
  if (!customerName || customerName.length < 2) missing.push("ime osobe");
  if (!isValidPhoneForGuardrail(customerPhone)) missing.push("broj telefona");

  if (!missing.length) return null;

  return {
    ok: false,
    error: "booking_missing_required_fields",
    missing,
    message: `Ne smijes rezervirati termin. Prvo pitaj korisnika za: ${missing.join(", ")}.`
  };
}

function selectVoiceFriendlySlots(slots = [], durationMinutes = 30, limit = 3) {
  const selected = [];
  const minimumGapMs = Math.max(15, Number(durationMinutes) || 30) * 60 * 1000;

  for (const slot of slots) {
    const overlapsSelected = selected.some(
      (selectedSlot) => Math.abs(slot.startsAt.getTime() - selectedSlot.startsAt.getTime()) < minimumGapMs
    );
    if (overlapsSelected) continue;

    selected.push(slot);
    if (selected.length >= limit) break;
  }

  return selected.length ? selected : slots.slice(0, limit);
}

function filterSlotsByPreferredTime(slots = [], preferredTime, timezone = "Europe/Zagreb") {
  const preferredMinutes = minutesFromClock(preferredTime);
  if (preferredMinutes == null) return slots;

  const preferredWindowStart = preferredMinutes - 30;
  const preferredWindowEnd = preferredMinutes + 120;
  const directMatches = slots.filter((slot) => {
    const slotMinutes = minutesFromClock(formatCroatianClockTime(slot.startsAt, timezone));
    return slotMinutes >= preferredWindowStart && slotMinutes <= preferredWindowEnd;
  });

  if (directMatches.length) return directMatches;

  // If the exact requested window is full, return the nearest later options first,
  // then earlier ones. This keeps the assistant honest without saying "nothing"
  // just because the first few morning slots were returned previously.
  const laterSlots = slots.filter((slot) => minutesFromClock(formatCroatianClockTime(slot.startsAt, timezone)) > preferredMinutes);
  if (laterSlots.length) return laterSlots;

  return slots
    .slice()
    .sort((a, b) => {
      const aDistance = Math.abs(minutesFromClock(formatCroatianClockTime(a.startsAt, timezone)) - preferredMinutes);
      const bDistance = Math.abs(minutesFromClock(formatCroatianClockTime(b.startsAt, timezone)) - preferredMinutes);
      return aDistance - bDistance;
    });
}

function minutesFromClock(value) {
  const match = String(value || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
}

function formatWorkingWindows(windows = []) {
  if (!windows.length) return "Nema postavljenog radnog vremena za taj dan.";
  return windows.map((window) => `${window.startTime}-${window.endTime}`).join(", ");
}

function isClosingAssistantText(text) {
  const normalized = normalizeForIntent(text);
  if (!normalized) return false;

  const closingPhrases = [
    "lijep pozdrav",
    "ugodan dan",
    "ugodna vecer",
    "dovidenja",
    "vidimo se",
    "hvala vam i pozdrav",
    "hvala i pozdrav",
    "pozdrav i ugodan dan",
    "pozdrav i lijep dan",
    "svako dobro"
  ];

  return closingPhrases.some((phrase) => normalized.includes(phrase));
}

function shouldCancelClosingHangup(text) {
  const normalized = normalizeForIntent(text);
  if (!normalized) return false;
  if (isClosingAssistantText(normalized)) return false;
  if (normalized.length <= 6) return false;

  const meaningfulFollowupPhrases = [
    "cekaj",
    "samo",
    "imam pitanje",
    "jos jedno",
    "mozes",
    "mogu",
    "trebam",
    "zelim",
    "promijeni",
    "otkazi",
    "nije",
    "ne odgovara",
    "ponovi",
    "krivo"
  ];

  return meaningfulFollowupPhrases.some((phrase) => normalized.includes(phrase));
}

function isExplicitCancellationConfirmation(value) {
  const normalized = normalizeForIntent(value);
  if (!normalized) return false;

  const rejectionPhrases = [
    "ne zelim",
    "nemoj",
    "ne otkazuj",
    "ne otkazite",
    "ipak ne",
    "ostavi termin"
  ];
  if (rejectionPhrases.some((phrase) => normalized.includes(phrase))) {
    return false;
  }

  const exactConfirmations = new Set([
    "da",
    "moze",
    "potvrdujem",
    "otkazi",
    "otkazite",
    "da otkazi",
    "da otkazite",
    "moze otkazi",
    "moze otkazite",
    "zelim otkazati",
    "zelim da otkazite",
    "potvrdujem otkazivanje"
  ]);
  if (exactConfirmations.has(normalized)) return true;

  const clearConfirmationPhrases = [
    "da zelim otkazati",
    "da mozete otkazati",
    "slobodno otkazite",
    "potvrdujem da otkazujem",
    "potvrdujem da otkazete",
    "potvrdujem otkazivanje termina"
  ];

  return clearConfirmationPhrases.some((phrase) => normalized.includes(phrase));
}

function normalizeForIntent(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatCroatianClockTime(date, timezone = "Europe/Zagreb") {
  const parts = clockPartsInTimezone(date, timezone);
  return `${parts.hour}:${parts.minute}`;
}

function localDateOnly(date, timezone = "Europe/Zagreb") {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "Europe/Zagreb",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatCroatianSpokenDate(date, timezone = "Europe/Zagreb") {
  return new Intl.DateTimeFormat("hr-HR", {
    timeZone: timezone || "Europe/Zagreb",
    weekday: "long",
    day: "numeric",
    month: "long"
  }).format(new Date(date));
}

function utcClockTime(date) {
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
}

function spokenCroatianClockTime(date, timezone = "Europe/Zagreb") {
  const parts = clockPartsInTimezone(date, timezone);
  const hours = Number(parts.hour);
  const minutes = Number(parts.minute);
  const hourText = spokenCroatianHour(hours);

  if (minutes === 0) return `u ${hourText}`;
  if (minutes === 15) return `u ${hourText} i petnaest`;
  if (minutes === 30) return `u ${hourText} i trideset`;
  if (minutes === 45) return `u petnaest do ${spokenCroatianHour((hours + 1) % 24)}`;
  return `u ${hourText} i ${spokenCroatianMinute(minutes)}`;
}

function clockPartsInTimezone(date, timezone = "Europe/Zagreb") {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "Europe/Zagreb",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function spokenCroatianHour(hour) {
  const normalized = Number(hour) || 0;
  const words = {
    0: "ponoc",
    1: "jedan",
    2: "dva",
    3: "tri",
    4: "cetiri",
    5: "pet",
    6: "sest",
    7: "sedam",
    8: "osam",
    9: "devet",
    10: "deset",
    11: "jedanaest",
    12: "dvanaest",
    13: "trinaest",
    14: "cetrnaest",
    15: "petnaest",
    16: "sesnaest",
    17: "sedamnaest",
    18: "osamnaest",
    19: "devetnaest",
    20: "dvadeset",
    21: "dvadeset i jedan",
    22: "dvadeset i dva",
    23: "dvadeset i tri"
  };
  return words[normalized] || String(normalized);
}

function spokenCroatianMinute(minute) {
  const normalized = Number(minute) || 0;
  const words = {
    5: "pet",
    10: "deset",
    20: "dvadeset",
    25: "dvadeset i pet",
    35: "trideset i pet",
    40: "cetrdeset",
    50: "pedeset",
    55: "pedeset i pet"
  };
  return words[normalized] || String(normalized);
}

function activeServicesPrompt(client = null) {
  const services = Array.isArray(client?.services) ? client.services : [];
  if (!services.length) {
    return "Aktivne usluge nisu unesene. Ako osoba trazi termin, zabiljezi zahtjev i reci da ce se netko javiti.";
  }

  const lines = services.slice(0, 30).map((service) => {
    const description = String(service.description || "").trim();
    const price = Number.isInteger(service.priceCents) ? `, cijena ${formatPrice(service.priceCents)}` : "";
    return `- ${service.name} (${service.durationMinutes} min${price})${description ? `: ${description}` : ""}`;
  });

  return [
    "AKTIVNE USLUGE KLIJENTA:",
    ...lines,
    "Biraj samo iz ovog popisa. Ako korisnik opisuje problem, mapiraj ga na najblizu uslugu iz popisa."
  ].join("\n");
}

function formatPrice(priceCents) {
  return `${(priceCents / 100).toFixed(2)} EUR`;
}

function resolveCustomerPhoneForBooking(value, callerPhone = "") {
  const raw = String(value || "").trim();
  const normalized = normalizePhoneForGuardrail(value);
  if (isValidPhoneForGuardrail(normalized)) return normalized;

  const fallback = normalizePhoneForGuardrail(callerPhone);
  if (isValidPhoneForGuardrail(fallback) && (!raw || isCallerPhoneReference(raw))) return fallback;

  return normalized;
}

function isCallerPhoneReference(value) {
  const normalized = String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");

  return [
    "ovaj broj",
    "s ovog broja",
    "sa ovog broja",
    "broj s kojeg zovem",
    "broj sa kojeg zovem",
    "imate moj broj",
    "ovaj s kojeg zovem",
    "isti broj",
    "moj broj"
  ].some((phrase) => normalized.includes(phrase));
}

function getCallerPhoneFromRequest(req) {
  if (!req?.url) return "";
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    return (
      url.searchParams.get("callerPhone") ||
      url.searchParams.get("caller_phone") ||
      url.searchParams.get("from") ||
      ""
    );
  } catch {
    return "";
  }
}

function extractCallerPhoneFromInfobipEvent(event = {}) {
  const customData = event.customData && typeof event.customData === "object" ? event.customData : {};
  const candidates = [
    event.callerPhone,
    event.caller_phone,
    event.from,
    event.msisdn,
    event.phoneNumber,
    event.parentCall?.from,
    event.parentCall?.endpoint?.phoneNumber,
    event.dialog?.parentCall?.from,
    event.dialog?.parentCall?.endpoint?.phoneNumber,
    event.properties?.from,
    event.properties?.parentCall?.from,
    event.properties?.dialog?.parentCall?.from,
    event.properties?.dialog?.parentCall?.endpoint?.phoneNumber,
    customData.callerPhone,
    customData.caller_phone,
    customData.from
  ];

  for (const candidate of candidates) {
    const normalized = normalizePhoneForGuardrail(candidate);
    if (isValidPhoneForGuardrail(normalized)) return normalized;
  }

  return "";
}

function normalizePhoneForGuardrail(value) {
  return String(value || "").replace(/[^\d+]/g, "");
}

function isValidPhoneForGuardrail(value) {
  return String(value || "").replace(/[^\d]/g, "").length >= 6;
}

function dateContextForPrompt() {
  const now = new Date();
  const today = localDateParts(now);
  const weekdays = [
    ["ponedjeljak", 1],
    ["utorak", 2],
    ["srijeda", 3],
    ["cetvrtak", 4],
    ["petak", 5],
    ["subota", 6],
    ["nedjelja", 7]
  ];

  const nextDays = weekdays
    .map(([name, isoDay]) => `${name}: ${nextIsoWeekdayDate(today, isoDay)}`)
    .join(", ");

  return [
    `Danas je ${today.date} (${today.weekdayName}).`,
    `Sljedeci dani u tjednu su: ${nextDays}.`,
    "Ako korisnik kaze samo 'utorak', koristi sljedeci buduci utorak iz ovog konteksta.",
    "Ako nisi siguran koji datum korisnik misli, pitaj ga da potvrdi datum."
  ].join(" ");
}

function resolveDatePhrase(phrase) {
  const today = localDateParts(new Date());
  const normalized = normalizeCroatianDatePhrase(phrase);
  const explicitDate = normalized.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (explicitDate) {
    const date = explicitDate[0];
    return {
      phrase,
      date,
      weekdayName: weekdayNameForDate(date),
      today: today.date
    };
  }

  if (normalized.includes("prekosutra")) {
    const date = addDaysToDateOnly(today.date, 2);
    return { phrase, date, weekdayName: weekdayNameForDate(date), today: today.date };
  }

  if (normalized.includes("sutra")) {
    const date = addDaysToDateOnly(today.date, 1);
    return { phrase, date, weekdayName: weekdayNameForDate(date), today: today.date };
  }

  if (normalized.includes("danas")) {
    return { phrase, date: today.date, weekdayName: today.weekdayName, today: today.date };
  }

  const weekdays = [
    ["ponedjeljak", 1],
    ["utorak", 2],
    ["srijeda", 3],
    ["cetvrtak", 4],
    ["petak", 5],
    ["subota", 6],
    ["nedjelja", 7]
  ];

  const matched = weekdays.find(([name]) => normalized.includes(name));
  if (matched) {
    const [weekdayName, isoDay] = matched;
    return {
      phrase,
      date: nextIsoWeekdayDate(today, isoDay),
      weekdayName,
      today: today.date
    };
  }

  return {
    phrase,
    date: null,
    weekdayName: null,
    today: today.date,
    needsClarification: true,
    message: "Nije moguce sigurno odrediti datum. Pitaj korisnika da ponovi datum."
  };
}

function localDateParts(date) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Zagreb",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "long"
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  const dateOnly = `${parts.year}-${parts.month}-${parts.day}`;
  return {
    date: dateOnly,
    weekdayName: englishWeekdayToCroatian(parts.weekday),
    isoDay: isoDayFromEnglishWeekday(parts.weekday)
  };
}

function normalizeCroatianDatePhrase(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

function addDaysToDateOnly(dateOnly, days) {
  const [year, month, day] = dateOnly.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1, day + days, 12, 0, 0));
  return formatDateOnly(target);
}

function weekdayNameForDate(dateOnly) {
  const [year, month, day] = dateOnly.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Zagreb",
    weekday: "long"
  }).format(date);
  return englishWeekdayToCroatian(weekday);
}

function nextIsoWeekdayDate(today, targetIsoDay) {
  let daysToAdd = targetIsoDay - today.isoDay;
  if (daysToAdd <= 0) daysToAdd += 7;

  const [year, month, day] = today.date.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1, day + daysToAdd, 12, 0, 0));
  return formatDateOnly(target);
}

function englishWeekdayToCroatian(weekday) {
  return {
    Monday: "ponedjeljak",
    Tuesday: "utorak",
    Wednesday: "srijeda",
    Thursday: "cetvrtak",
    Friday: "petak",
    Saturday: "subota",
    Sunday: "nedjelja"
  }[weekday] || weekday;
}

function isoDayFromEnglishWeekday(weekday) {
  return {
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
    Sunday: 7
  }[weekday] || 1;
}

function greetingResponseEvent(client = null) {
  const greeting =
    client?.greetingMessage?.trim() || `Dobar dan, ${client?.businessName || RECEPTIONIST_COMPANY_NAME}, izvolite.`;
  return {
    type: "response.create",
    response: {
      output_modalities: ["audio"],
      instructions: `Reci samo kratko i prirodno: "${greeting}"`
    }
  };
}

async function loadBookingClient() {
  return loadBookingClientByRequest(null);
}

async function loadBookingClientByRequest(req) {
  const requestClientId = getClientIdFromRequest(req);
  if (requestClientId) {
    try {
      const client = await prisma.client.findFirst({
        where: {
          id: requestClientId,
          isActive: true
        },
        include: {
          services: { where: { isActive: true } },
          availabilityRules: { where: { isActive: true } }
        }
      });
      if (!client) {
        log("warn", "ClientId from WebSocket URL not found or inactive", { clientId: requestClientId });
      }
      return client;
    } catch (error) {
      log("error", "Failed loading booking client by clientId", {
        clientId: requestClientId,
        error: serializeError(error)
      });
      return null;
    }
  }

  if (!BOOKING_CLIENT_PHONE_NUMBER) {
    log("warn", "BOOKING_CLIENT_PHONE_NUMBER is missing; booking tools will be unavailable");
    return null;
  }

  try {
    const client = await findClientByPhoneNumber(BOOKING_CLIENT_PHONE_NUMBER);
    if (!client) {
      log("warn", "Booking client not found", {
        phoneNumber: BOOKING_CLIENT_PHONE_NUMBER
      });
    }
    return client;
  } catch (error) {
    log("error", "Failed loading booking client", {
      phoneNumber: BOOKING_CLIENT_PHONE_NUMBER,
      error: serializeError(error)
    });
    return null;
  }
}

function getClientIdFromRequest(req) {
  if (!req?.url) return null;
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    return url.searchParams.get("clientId") || url.searchParams.get("client_id");
  } catch {
    return null;
  }
}

function clientVoice(client) {
  return client?.voice || OPENAI_VOICE;
}

function resamplePcm16(buffer, fromRate, toRate) {
  if (fromRate === toRate) return buffer;
  if (!buffer.length) return buffer;

  const inputSamples = Math.floor(buffer.length / 2);
  if (inputSamples <= 1) return buffer;

  const outputSamples = Math.max(1, Math.round((inputSamples * toRate) / fromRate));
  const output = Buffer.alloc(outputSamples * 2);

  for (let i = 0; i < outputSamples; i += 1) {
    const sourcePosition = (i * fromRate) / toRate;
    const sourceIndex = Math.min(inputSamples - 1, Math.floor(sourcePosition));
    const nextIndex = Math.min(inputSamples - 1, sourceIndex + 1);
    const fraction = sourcePosition - sourceIndex;
    const currentSample = buffer.readInt16LE(sourceIndex * 2);
    const nextSample = buffer.readInt16LE(nextIndex * 2);
    const interpolated = Math.round(currentSample + (nextSample - currentSample) * fraction);
    output.writeInt16LE(clampPcm16(interpolated), i * 2);
  }

  return output;
}

function processOutputPcm16(buffer, gain, noiseGate) {
  if (!buffer.length) return buffer;

  const output = Buffer.allocUnsafe(buffer.length);
  const samples = Math.floor(buffer.length / 2);
  const safeGain = Number.isFinite(gain) ? gain : 1;
  const safeNoiseGate = Number.isFinite(noiseGate) ? Math.max(0, noiseGate) : 0;

  for (let i = 0; i < samples; i += 1) {
    let sample = buffer.readInt16LE(i * 2);
    sample = Math.round(sample * safeGain);
    if (Math.abs(sample) <= safeNoiseGate) sample = 0;
    output.writeInt16LE(softLimitPcm16(sample), i * 2);
  }

  if (buffer.length % 2 === 1) {
    output[buffer.length - 1] = buffer[buffer.length - 1];
  }

  return output;
}

function applyPcm16FadeOut(buffer) {
  if (!buffer.length) return buffer;

  const samples = Math.floor(buffer.length / 2);
  if (samples <= 1) return buffer;

  for (let i = 0; i < samples; i += 1) {
    const sample = buffer.readInt16LE(i * 2);
    const gain = 1 - i / (samples - 1);
    buffer.writeInt16LE(clampPcm16(Math.round(sample * gain)), i * 2);
  }

  return buffer;
}

function softLimitPcm16(value) {
  const clamped = clampPcm16(value);
  const normalized = clamped / 32768;
  return clampPcm16(Math.round(Math.tanh(normalized * 1.15) * 32767));
}

function processInputPcm16(buffer, noiseGate) {
  if (!buffer.length) return buffer;

  const safeNoiseGate = Number.isFinite(noiseGate) ? Math.max(0, noiseGate) : 0;
  if (safeNoiseGate === 0) return buffer;

  const output = Buffer.allocUnsafe(buffer.length);
  const samples = Math.floor(buffer.length / 2);

  for (let i = 0; i < samples; i += 1) {
    let sample = buffer.readInt16LE(i * 2);
    if (Math.abs(sample) <= safeNoiseGate) sample = 0;
    output.writeInt16LE(sample, i * 2);
  }

  if (buffer.length % 2 === 1) {
    output[buffer.length - 1] = buffer[buffer.length - 1];
  }

  return output;
}

function clampPcm16(value) {
  if (value > 32767) return 32767;
  if (value < -32768) return -32768;
  return value;
}

function openAiInputNoiseReduction() {
  if (OPENAI_INPUT_NOISE_REDUCTION === "null" || OPENAI_INPUT_NOISE_REDUCTION === "disabled") {
    return null;
  }
  if (OPENAI_INPUT_NOISE_REDUCTION === "far_field") {
    return { type: "far_field" };
  }
  return { type: "near_field" };
}

async function summarizeCallTranscript(transcript) {
  if (!transcript.length) {
    return {
      shortSummary: "Nema dostupnog transkripta poziva.",
      callerName: null,
      callerPhone: null,
      reason: null,
      desiredTime: null,
      nextStep: "Provjeriti poziv rucno ako je potrebno."
    };
  }

  try {
    const text = transcript.map((item) => `${item.role}: ${item.text}`).join("\n");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), OPENAI_SUMMARY_TIMEOUT_MS);

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: OPENAI_SUMMARY_MODEL,
        input: [
          {
            role: "system",
            content:
              "Ti sažimaš telefonske pozive za vlasnika biznisa. Vrati isključivo JSON bez markdowna."
          },
          {
            role: "user",
            content: [
              "Sažmi ovaj poziv na hrvatskom.",
              "Vrati JSON s poljima: shortSummary, callerName, callerPhone, reason, desiredTime, nextStep.",
              "Ako nešto nije poznato, koristi null.",
              "",
              text
            ].join("\n")
          }
        ],
        text: {
          format: {
            type: "json_object"
          }
        }
      }),
      signal: controller.signal
    });

    clearTimeout(timeout);

    if (!response.ok) {
      const details = await response.text();
      throw new Error(`OpenAI summary failed ${response.status}: ${details.slice(0, 300)}`);
    }

    const data = await response.json();
    const outputText = extractResponseText(data);
    return safeJsonParse(outputText) || fallbackSummary(transcript);
  } catch (error) {
    log("warn", "Using fallback call summary", { error: serializeError(error) });
    return fallbackSummary(transcript);
  }
}

function fallbackSummary(transcript) {
  const callerLines = transcript.filter((item) => item.role === "caller").map((item) => item.text);
  const allText = transcript.map((item) => item.text).join(" ");
  const phoneMatch = allText.match(/(?:\+?\d[\d\s-]{6,}\d)/);

  return {
    shortSummary: callerLines.length
      ? callerLines.slice(0, 3).join(" ")
      : "Poziv je zavrsen, ali nema dovoljno caller transkripta za sazetak.",
    callerName: null,
    callerPhone: phoneMatch ? phoneMatch[0].replace(/\s+/g, " ").trim() : null,
    reason: null,
    desiredTime: null,
    nextStep: "Pregledati transkript i javiti se korisniku ako je ostavio kontakt."
  };
}

function extractResponseText(response) {
  if (typeof response.output_text === "string") return response.output_text;
  const chunks = [];
  for (const item of response.output || []) {
    for (const content of item.content || []) {
      if (typeof content.text === "string") chunks.push(content.text);
    }
  }
  return chunks.join("\n");
}

async function saveCallRecord(record) {
  await fs.mkdir(CALL_RECORDS_DIR, { recursive: true });
  const safeCallId = (record.callId || record.connectionId).replace(/[^a-zA-Z0-9_-]/g, "_");
  const datePrefix = record.startedAt.slice(0, 10);
  const filePath = path.join(CALL_RECORDS_DIR, `${datePrefix}-${safeCallId}.json`);
  await fs.writeFile(filePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return filePath;
}

async function sendSummaryEmail(record, filePath) {
  if (!EMAIL_SUMMARY_ENABLED) return;
  if (!SMTP_HOST || !EMAIL_TO) {
    log("warn", "Email summary enabled but SMTP_HOST or EMAIL_TO is missing", {
      connectionId: record.connectionId
    });
    return;
  }

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_SECURE,
    auth: SMTP_USER || SMTP_PASS ? { user: SMTP_USER, pass: SMTP_PASS } : undefined
  });

  const summary = record.summary || {};
  const subject = `Novi AI poziv - ${record.company}`;
  const text = [
    "Novi AI telefonski poziv",
    "",
    `Firma: ${record.company}`,
    `Pocetak: ${record.startedAt}`,
    `Trajanje: ${record.durationSeconds ?? "nepoznato"}s`,
    `Call ID: ${record.callId || record.connectionId}`,
    "",
    "Sazetak:",
    summary.shortSummary || "Nema sazetka.",
    "",
    `Ime: ${summary.callerName || "nije poznato"}`,
    `Telefon: ${summary.callerPhone || "nije poznato"}`,
    `Razlog: ${summary.reason || "nije poznato"}`,
    `Zeljeni termin: ${summary.desiredTime || "nije poznato"}`,
    `Sljedeci korak: ${summary.nextStep || "Pregledati transkript."}`,
    "",
    "Transkript:",
    ...record.transcript.map((item) => `${item.role}: ${item.text}`),
    "",
    `JSON zapis: ${filePath}`
  ].join("\n");

  await transporter.sendMail({
    from: EMAIL_FROM,
    to: EMAIL_TO,
    subject,
    text
  });

  log("info", "Call summary email sent", {
    connectionId: record.connectionId,
    to: EMAIL_TO
  });
}

function frameBytes(sampleRate) {
  return Math.round((sampleRate * INFOBIP_PACKETIZATION_MS) / 1000) * 2;
}

function formatDateOnly(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function parseRateFromContentType(contentType) {
  if (typeof contentType !== "string") return null;
  const match = contentType.match(/rate=(\d+)/i);
  return match ? Number(match[1]) : null;
}

function safeJsonParse(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function normalizeTranscriptText(text) {
  if (typeof text !== "string") return "";

  const transliterated = transliterateCyrillicToLatin(text).replace(/\s+/g, " ").trim();
  if (!transliterated) return "";

  const hasLatinOrNumber = /[A-Za-zÀ-ž0-9]/.test(transliterated);
  const hasNonLatinScript = /[\u0590-\u08ff\u0900-\u097f\u3040-\u30ff\u3400-\u9fff]/.test(transliterated);

  if (!hasLatinOrNumber && hasNonLatinScript) return "Nerazumljivo.";
  return transliterated;
}

function transliterateCyrillicToLatin(text) {
  const map = {
    А: "A",
    а: "a",
    Б: "B",
    б: "b",
    В: "V",
    в: "v",
    Г: "G",
    г: "g",
    Д: "D",
    д: "d",
    Ђ: "Đ",
    ђ: "đ",
    Е: "E",
    е: "e",
    Ж: "Ž",
    ж: "ž",
    З: "Z",
    з: "z",
    И: "I",
    и: "i",
    Ј: "J",
    ј: "j",
    К: "K",
    к: "k",
    Л: "L",
    л: "l",
    Љ: "Lj",
    љ: "lj",
    М: "M",
    м: "m",
    Н: "N",
    н: "n",
    Њ: "Nj",
    њ: "nj",
    О: "O",
    о: "o",
    П: "P",
    п: "p",
    Р: "R",
    р: "r",
    С: "S",
    с: "s",
    Т: "T",
    т: "t",
    Ћ: "Ć",
    ћ: "ć",
    У: "U",
    у: "u",
    Ф: "F",
    ф: "f",
    Х: "H",
    х: "h",
    Ц: "C",
    ц: "c",
    Ч: "Č",
    ч: "č",
    Џ: "Dž",
    џ: "dž",
    Ш: "Š",
    ш: "š",
    Ё: "Jo",
    ё: "jo",
    Й: "J",
    й: "j",
    Ы: "Y",
    ы: "y",
    Э: "E",
    э: "e",
    Ю: "Ju",
    ю: "ju",
    Я: "Ja",
    я: "ja",
    Ъ: "",
    ъ: "",
    Ь: "",
    ь: ""
  };

  return text.replace(/[\u0400-\u04ff]/g, (char) => map[char] ?? char);
}

function asBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.from(data);
}

function createConnectionId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function requestCallHangup(callId, connectionId) {
  if (!CALLS_BACKEND_INTERNAL_URL) return;

  const headers = { "Content-Type": "application/json" };
  if (INTERNAL_API_TOKEN) headers.Authorization = `Bearer ${INTERNAL_API_TOKEN}`;

  const response = await fetch(`${CALLS_BACKEND_INTERNAL_URL}/internal/calls/${encodeURIComponent(callId)}/hangup`, {
    method: "POST",
    headers,
    body: JSON.stringify({ source: "ws-backend", connectionId })
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`calls-backend hangup failed ${response.status}: ${text.slice(0, 300)}`);
  }

  log("info", "Call hangup API request succeeded", {
    connectionId,
    callId
  });
}

function stripTrailingSlash(value) {
  return value.replace(/\/+$/, "");
}

function maskPhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length <= 6) return "***";
  return `${digits.slice(0, 3)}***${digits.slice(-3)}`;
}

function assertRequiredEnv() {
  if (!OPENAI_API_KEY) log("warn", "Missing env var OPENAI_API_KEY");
}

function serializeError(error) {
  return {
    message: error?.message,
    stack: error?.stack
  };
}

function shutdownServer() {
  if (shuttingDown) return;
  shuttingDown = true;
  log("info", "Shutting down ws-backend");
  for (const client of wss.clients) {
    client.close(1001, "server_shutdown");
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

function log(level, message, meta = {}) {
  console[level === "error" ? "error" : level === "warn" ? "warn" : "log"](
    JSON.stringify({
      ts: new Date().toISOString(),
      level,
      service: "ws-backend",
      message,
      ...meta
    })
  );
}
