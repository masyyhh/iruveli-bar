export const orderStates=['Awaiting approval','Preparing','Ready','Collected'];
export const terminalOrder=status=>status==='Collected'||status==='Rejected';
export const orderLabel=status=>status==='Ready'?'Ready to collect':status;
export const orderReference=id=>'#'+String(id).padStart(3,'0');
