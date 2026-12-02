import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Wrench,
  XCircle,
} from 'lucide-react';

interface StatusLabelProps {
  status: string;
}

export const StatusLabel: React.FC<StatusLabelProps> = ({status}) => {
  switch (status) {
    case 'Operational':
    case 'Completed':
    case 'Resolved':
    case 'Closed':
    case 'Healthy':
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold tracking-tight text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'Degraded':
    case 'Investigating':
    case 'Monitoring':
    case 'In Progress':
    case 'High':
    case 'Due Soon':
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold tracking-tight text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'Offline':
    case 'Critical':
    case 'Overdue':
    case 'Cancelled':
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold tracking-tight text-rose-700 dark:text-rose-400 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'Under Maintenance':
    case 'Scheduled':
    case 'New':
    case 'Medium':
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold tracking-tight text-app-info whitespace-nowrap">
          {status === 'Under Maintenance' ? (
            <Wrench className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Clock className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{status}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold tracking-tight text-app-soft whitespace-nowrap">
          <HelpCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
  }
};
