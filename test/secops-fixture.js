'use strict';
// (v38) SECOPS-11 and SECOPS-7 as read from the live site on 18 Dec 2026 (read-only), cut down to what the engine reads.
// The automation comment keeps its real shape: an ATT&CK technique table with citations and links. Real dates and
// the real custom link type ("Problem/Incident": causes / is caused by). Used as a regression fixture only.
const adf = (text) => ({ type: 'doc', version: 1, content: text.split('\n').map((t) => ({ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] })) });
const ATTACK = [
  '| **Name**  | **Cloud Administration Command**  |',
  '| --- | --- |',
  '| Attack Tactic(s)  | Execution 9458  |',
  '| Description  | Adversaries may abuse cloud management services to execute commands within virtual machines or hybrid-joined devices. Resources such as AWS Systems Manager-Azure RunCommand-and Runbooks allow users to remotely run scripts in virtual machines by leveraging installed virtual machine agents.(Citation: AWS Systems Manager Run Command)(Citation: Microsoft Run Command) |',
  '',
  'If an adversary gains administrative access to a cloud environment-they may be able to abuse cloud management services to execute commands in the environment\'s virtual machines. Additionally-an adversary that compromises a service provider or delegated administrator account may similarly be able to leverage a [Trusted Relationship](https://attack.mitre.org/techniques/T1199) to execute commands in connected virtual machines.(Citation: MSTIC Nobelium Oct 2021) |',
  '',
  '| Data Sources  | Command: Command Execution-Process: Process Creation-Script: Script Execution  |',
  '| --- | --- |',
  '| Detection  | Command-line and scripting activities can be captured through proper logging of process execution with command-line arguments. If scripting is restricted for normal users-then any attempt to enable scripts running on a system would be considered suspicious. |',
  '| Domain  | enterprise-attack  |',
  '| **Name**  | **Command and Scripting Interpreter**  |',
  '| Description  | Most systems come with some built-in command-line interface, for example [Unix Shell](https://attack.mitre.org/techniques/T1059/004) and [PowerShell](https://attack.mitre.org/techniques/T1059/001). |',
].join('\n');
const NOTICE = '> https://example.atlassian.net/browse/SECOPS-7 "[Splunk] Auth Alert: Failure on component uiAuth, es.rest.error" has been changed to a status of **Completed**\n\n---\n\n> Please check this issue for more details';
const auto = { displayName: 'Automation for Jira', accountId: 'auto-1', accountType: 'app' };
const alana = { displayName: 'Alana Grant', accountId: 'u-alana', accountType: 'atlassian' };
const ISSUES = () => [
  {
    key: 'SECOPS-11',
    _history: [
      { id: '167703', author: auto, created: '2023-12-11T13:16:01.454-0500', items: [{ field: 'Link', toString: 'This issue is caused by SECOPS-7' }] },
      { id: '167924', author: auto, created: '2023-12-12T13:26:53.166-0500', items: [{ field: 'status', fromString: 'Investigating', toString: 'Containment' }] },
      { id: '168268', author: alana, created: '2023-12-13T18:39:14.327-0500', items: [{ field: 'status', fromString: 'Containment', toString: 'Canceled' }] },
      { id: '168273', author: auto, created: '2023-12-13T18:39:16.781-0500', items: [{ field: 'resolution', to: '10001', toString: "Won't Do" }] },
    ],
    fields: {
      summary: 'Active Threat Alert: [Splunk] Auth Alert: Failure on component uiAuth, es.rest.error',
      description: adf('```\nindex=wineventlog earliest=-30m latest=now source="WinEventLog:Security" (src_ip="10.14.111.60")\n```'),
      project: { key: 'SECOPS' }, labels: [], issuetype: { name: 'Security Incident' },
      status: { name: 'Cancelled', statusCategory: { key: 'done' } }, resolution: { name: "Won't Do" },
      created: '2023-12-11T13:16:00.053-0500', resolutiondate: '2023-12-13T18:39:16.763-0500', updated: '2023-12-15T15:55:05.312-0500',
      issuelinks: [{ id: '46639', type: { id: '10006', name: 'Problem/Incident', inward: 'is caused by', outward: 'causes' }, inwardIssue: { key: 'SECOPS-7', fields: { status: { name: 'Completed', statusCategory: { key: 'done' } } } } }],
      comment: { total: 2, comments: [
        { id: '65007', author: auto, created: '2023-12-12T12:24:03.509-0500', body: adf(ATTACK) },
        { id: '65224', author: alana, created: '2023-12-15T15:55:05.022-0500', body: adf(NOTICE) },
      ] },
    },
  },
  {
    key: 'SECOPS-7',
    fields: {
      summary: '[Splunk] Auth Alert: Failure on component uiAuth, es.rest.error', description: null,
      project: { key: 'SECOPS' }, labels: [], issuetype: { name: '[System] Incident' },
      status: { name: 'Completed', statusCategory: { key: 'done' } }, resolution: { name: 'Done' },
      created: '2023-12-11T13:00:00.000-0500', resolutiondate: '2023-12-15T15:54:00.000-0500', updated: '2023-12-15T15:54:00.000-0500',
      issuelinks: [{ id: '46639', type: { id: '10006', name: 'Problem/Incident', inward: 'is caused by', outward: 'causes' }, outwardIssue: { key: 'SECOPS-11' } }],
      comment: { total: 0, comments: [] },
    },
  },
];
module.exports = { ISSUES, ATTACK, NOTICE, load: (fake) => { for (const i of ISSUES()) fake.issues.push(i); } };
