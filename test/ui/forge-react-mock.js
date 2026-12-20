// Stand-in for @forge/react so the real page code can render in Node with react-test-renderer.
const React = require('react');
const h = React.createElement;
const box = (name) => { const C = ({ children }) => h(name, null, children); C.displayName = name; return C; };
const names = ['User', 'Badge', 'Icon', 'DonutChart', 'PieChart', 'StackBarChart', 'HorizontalStackBarChart', 'Stack', 'Inline', 'Box', 'Heading', 'Text', 'Spinner', 'Tabs', 'TabList', 'Tab', 'TabPanel', 'SectionMessage', 'Label', 'Link', 'Lozenge', 'Tag', 'TagGroup', 'Strong', 'Em', 'ProgressBar', 'Toggle', 'Textfield', 'Code', 'Checkbox', 'Tooltip'];
const out = {};
for (const n of names) out[n] = box(n);
out.TextArea = ({ id, value, onChange }) => h('TextArea', { id, value, onChange });
out.Button = ({ children, onClick, isDisabled, type }) => h('Button', { onClick, isDisabled, type }, children);
out.Form = ({ children, onSubmit }) => h('Form', { onSubmit }, children);
out.Select = ({ options, value }) => {
  if (!Array.isArray(options)) throw new Error('Select options must be an array');
  options.forEach((o) => { if (typeof o.label !== 'string') throw new Error('bad option'); });
  return h('Select', { value: value && value.value }, options.length);
};
// Same transform as the real DynamicTable: head.cells and every row's cells are mapped, and a function component in a cell is called directly.
out.DynamicTable = ({ head, rows, emptyView }) => {
  const cell = (c) => { const x = c.content; return React.isValidElement(x) && typeof x.type === 'function' ? x.type(x.props) : x; };
  const hd = head ? head.cells.map((c) => h('Cell', { key: c.key }, cell(c))) : null;
  const rs = rows ? rows.map((r) => h('Row', { key: r.key }, r.cells.map((c) => h('Cell', { key: c.key }, cell(c))))) : null;
  return h('DynamicTable', null, hd, rs && rs.length ? rs : emptyView);
};
out.xcss = (x) => x;
out.useProductContext = () => ({ siteUrl: 'https://example.atlassian.net' });
let rendered = null;
out.default = { render: (el) => { rendered = el; } };
out.__rendered = () => rendered;
out.__esModule = true;
module.exports = out;
