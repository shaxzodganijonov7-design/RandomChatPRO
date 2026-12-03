const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: "*" },
  maxHttpBufferSize: 1e6
});

const PORT = process.env.PORT || 3000;

app.use(express.static("public"));

app.get("/health", (req, res) => {
  res.json({ status: "online", app: "Random Chat PRO" });
});

// TURN/STUN ma'lumotlari server tomonda saqlanadi.
app.get("/ice-servers", (req, res) => {
  const iceServers = [
    { urls: "stun:stun.l.google.com:19302" }
  ];

  const urls = (process.env.TURN_URLS || "")
    .split(",")
    .map(x => x.trim())
    .filter(Boolean);

  if (
    urls.length &&
    process.env.TURN_USERNAME &&
    process.env.TURN_CREDENTIAL
  ) {
    iceServers.push({
      urls,
      username: process.env.TURN_USERNAME,
      credential: process.env.TURN_CREDENTIAL
    });
  }

  res.json({ iceServers });
});

let waitingUsers = [];
const partners = new Map();
const lastMessageTime = new Map();

function removeWaiting(id) {
  waitingUsers = waitingUsers.filter(x => x !== id);
}

function endChat(id, eventName = "partner-left") {
  const partner = partners.get(id);
  if (!partner) return;

  partners.delete(id);
  partners.delete(partner);

  io.to(partner).emit(eventName);
}

function matchUser(socket) {
  removeWaiting(socket.id);

  if (partners.has(socket.id)) {
    endChat(socket.id);
  }

  while (waitingUsers.length) {
    const partnerId = waitingUsers.shift();

    if (
      partnerId !== socket.id &&
      io.sockets.sockets.has(partnerId) &&
      !partners.has(partnerId)
    ) {
      partners.set(socket.id, partnerId);
      partners.set(partnerId, socket.id);

      socket.emit("matched", { initiator: true });
      io.to(partnerId).emit("matched", { initiator: false });

      console.log("Matched:", socket.id, partnerId);
      return;
    }
  }

  waitingUsers.push(socket.id);
  socket.emit("searching");
}

io.on("connection", socket => {
  console.log("Connected:", socket.id);

  socket.on("random-join", () => {
    matchUser(socket);
  });

  socket.on("video-signal", data => {
    const partner = partners.get(socket.id);
    if (!partner || !data) return;

    // Faqat SDP yoki ICE ma'lumotlarini uzatamiz.
    if (data.description) {
      const type = data.description.type;
      if (!["offer", "answer"].includes(type)) return;
    }

    if (data.candidate && typeof data.candidate !== "object") return;

    io.to(partner).emit("video-signal", data);
  });

  socket.on("next", () => {
    removeWaiting(socket.id);
    endChat(socket.id, "partner-next");
    matchUser(socket);
  });

  socket.on("leave-chat", () => {
    removeWaiting(socket.id);
    endChat(socket.id, "partner-left");
  });

  socket.on("report", () => {
    const partner = partners.get(socket.id);

    console.log("REPORT:", {
      reporter: socket.id,
      reported: partner || "none",
      time: new Date().toISOString()
    });

    removeWaiting(socket.id);
    endChat(socket.id);

    socket.emit("report-received");
  });

  socket.on("chat-message", message => {
    const partner = partners.get(socket.id);
    if (!partner || typeof message !== "string") return;

    const clean = message.trim().slice(0, 500);
    if (!clean) return;

    const now = Date.now();
    const last = lastMessageTime.get(socket.id) || 0;

    if (now - last < 700) return;
    lastMessageTime.set(socket.id, now);

    io.to(partner).emit("chat-message", clean);
  });

  socket.on("disconnect", () => {
    removeWaiting(socket.id);
    endChat(socket.id);
    lastMessageTime.delete(socket.id);
    console.log("Disconnected:", socket.id);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("Random Chat PRO running on port", PORT);
});
