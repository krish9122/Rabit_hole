
import { io } from "socket.io-client";

// Use the local backend unless another URL is supplied.
const serverUrl = process.env.SOCKET_URL ?? "http://localhost:3000";

// Read connection details from environment variables.
const cookie = process.env.SOCKET_COOKIE;
const roomId = process.env.ROOM_ID;
const role = process.env.ROLE;

// Validate required environment variables.
if (!roomId) {
  throw new Error("ROOM_ID environment variable is required");
}

if (!cookie) {
  throw new Error("SOCKET_COOKIE environment variable is required");
}

if (role !== "sender" && role !== "receiver") {
  throw new Error('ROLE must be either "sender" or "receiver"');
}

// Create a Socket.IO client that simulates a browser connection.
const socket = io(serverUrl, {
  extraHeaders: {
    Cookie: cookie,
  },
  reconnection: false,
  timeout: 5000,
});

// The receiver listens for messages broadcast by the server.
if (role === "receiver") {
  socket.on("new_message", (message) => {
    console.log("\nNew message received:");
    console.log(message);

    // Disconnect after receiving the test message.
    socket.disconnect();
  });
}

// Runs after the server accepts the socket connection.
socket.on("connect", () => {
  console.log("Connected:", socket.id);
  console.log("Client role:", role);

  // Request permission to join the specified room.
  socket.timeout(5000).emit(
    "join_room",
    { roomId },
    (error:Error|null, response:any) => {
      if (error) {
        console.error("Room join acknowledgement timed out");
        socket.disconnect();
        return;
      }

      if (!response?.success) {
        console.error("Room join failed:", response);
        socket.disconnect();
        return;
      }

      console.log("Successfully joined room:", roomId);

      // Only the sender sends a test message.
      if (role === "sender") {
        socket.timeout(5000).emit(
          "send_message",
          {
            roomId,
            content: "Hello from Rabbit Hole!",
          },
          (messageError:Error|null, messageResponse:any) => {
            if (messageError) {
              console.error("Message acknowledgement timed out");
            } else {
              console.log("\nSend message response:");
              console.log(messageResponse);
            }

            socket.disconnect();
          }
        );
      } else {
        // Keep the receiver connected until it receives a message.
        console.log("Receiver is waiting for messages...");
      }
    }
  );
});

// Runs when authentication or connection fails.
socket.on("connect_error", (error) => {
  console.error("Connection rejected:", error.message);
  socket.disconnect();
});

// Handle unexpected disconnections.
socket.on("disconnect", (reason) => {
  console.log("Disconnected:", reason);
});
