// The Overruled page in Jira (Apps > Overruled). Three tabs:
//   Decisions  every decision, with proposals waiting for a person to confirm or reject
//   Eval       committed results from the held-out test, plus a live 3-case sample
//   Settings   what to check, how strict to be, the demo set and the model
import React, { useState } from 'react';
import ForgeReconciler, { Box, Heading, Stack, Tab, TabList, TabPanel, Tabs, Text, xcss } from '@forge/react';
import { DecisionsTab } from './components/DecisionsTab';
import { EvalTab } from './components/EvalTab';
import { SettingsTab } from './components/SettingsTab';

// Breathing room around the page. Jira places the app edge to edge.
const pageStyle = xcss({ paddingInline: 'space.400', paddingBlock: 'space.300' });
const panelStyle = xcss({ paddingBlockStart: 'space.300', width: '100%' });
const measure = xcss({ maxWidth: '640px' });

const App = () => {
  // Jira keeps a visited tab mounted, so the Decisions tab would go on showing old rows after the
  // demo set is loaded in Settings. Changing its key makes it load again.
  const [dataVersion, setDataVersion] = useState(0);
  return (
    <Box xcss={pageStyle}>
      <Stack space="space.300">
        <Box xcss={measure}>
          <Stack space="space.100">
            <Heading size="xlarge" as="h1">
              Overruled
            </Heading>
            <Text color="color.text.subtle">
              Decisions your team has recorded. New and edited issues in watched projects are checked
              against the active ones. A conflict is flagged only when it can be proven from the source.
            </Text>
          </Stack>
        </Box>
        <Tabs id="overruled-tabs">
          <TabList>
            <Tab>Decisions</Tab>
            <Tab>Eval</Tab>
            <Tab>Settings</Tab>
          </TabList>
          <TabPanel>
            <Box xcss={panelStyle}>
              <DecisionsTab key={dataVersion} />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box xcss={panelStyle}>
              <EvalTab />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box xcss={panelStyle}>
              <SettingsTab onDataChanged={() => setDataVersion((n) => n + 1)} />
            </Box>
          </TabPanel>
        </Tabs>
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
