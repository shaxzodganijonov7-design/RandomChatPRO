const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

const PORT = process.env.PORT || 3000;

app.use(express.static("public"));

app.get("/health", (req, res) => {
  res.json({ status: "online", app: "Random Chat PRO" });
});

const waitingUsers = [];
const partners = new Map();

function removeWaiting(id) {
  const index = waitingUsers.indexOf(id);
  if (index !== -1) waitingUsers.splice(index, 1);
}

function endChat(id) {
  const partner = partners.get(id);
  if (!partner) return;

  partners.delete(id);
  partners.delete(partner);

  io.to(partner).emit("partner-left");
}

io.on("connection", socket => {
  socket.on("random-join", () => {
    removeWaiting(socket.id);
    endChat(socket.id);

    let partner = null;

    while (waitingUsers.length) {
      const candidate = waitingUsers.shift();
      if (io.sockets.sockets.has(candidate)) {
        partner = candidate;
        break;
      }
    }

    if (!partner) {
      waitingUsers.push(socket.id);
      socket.emit("searching");
      return;
    }

    partners.set(socket.id, partner);
    partners.set(partner, socket.id);

    socket.emit("matched");
    io.to(partner).emit("matched");
  });

  // WebRTC signal almashinuvi
  socket.on("video-signal", data => {
    const partner = partners.get(socket.id);
    if (!partner || !data) return;

    io.to(partner).emit("video-signal", data);
  });

  socket.on("next", () => {
    removeWaiting(socket.id);
    endChat(socket.id);
    socket.emit("searching");
    waitingUsers.push(socket.id);
  });

  socket.on("leave-chat", () => {
    removeWaiting(socket.id);
    endChat(socket.id);
  });

  socket.on("report", () => {
    removeWaiting(socket.id);
    endChat(socket.id);
    socket.emit("report-received");
  });

  socket.on("disconnect", () => {
    removeWaiting(socket.id);
    endChat(socket.id);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("Random Chat PRO server online:", PORT);
});
