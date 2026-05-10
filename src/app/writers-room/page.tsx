"use client";

import { WritersRoomInterface } from "@/components/writers-room";
import { CopilotSidebar } from "@copilotkit/react-ui";

export default function WritersRoomPage() {
  return (
    <main>
      <CopilotSidebar
        defaultOpen={false}
        disableSystemMessage={true}
        clickOutsideToClose={false}
        labels={{
          title: "Writers Room Assistant",
          initial:
            "Use the room to inspect agent status. Ask me to start a draft, resolve a validation issue, or preview the output.",
        }}
        suggestions={[
          {
            title: "Review blockers",
            message: "Which writers room agents need attention?",
          },
          {
            title: "Resolve next action",
            message: "Help me decide the next human-in-the-loop action.",
          },
          {
            title: "Summarize status",
            message: "Summarize the current room status.",
          },
        ]}
      >
        <WritersRoomInterface />
      </CopilotSidebar>
    </main>
  );
}
