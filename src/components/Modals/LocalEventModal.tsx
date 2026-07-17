'use client';

import React, { useState, useEffect } from 'react';
import styles from './Modal.module.css';
import { useToast } from '../Toast/ToastContext';

interface LocalEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => void;
  config: any;
  initialData?: any;
}

const LocalEventModal: React.FC<LocalEventModalProps> = ({ isOpen, onClose, onSubmit, config, initialData }) => {
  const [formData, setFormData] = useState<any>({});
  const [loading, setLoading] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    if (isOpen) {
      const defaultData = initialData || {};
      if (!defaultData.date) {
        // Default to today's date if not provided
        defaultData.date = new Date().toISOString().split('T')[0];
      }
      setFormData(defaultData);
    }
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onSubmit(formData);
      showToast(initialData?.id ? 'Event updated!' : 'Event created!');
      onClose();
    } catch (error) {
      console.error("Error saving local event:", error);
      showToast("Failed to save event.", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()} style={{ maxWidth: '640px', borderRadius: '24px' }}>
        <div className={styles.modalHeader} style={{ padding: '32px 40px 16px', borderBottom: 'none' }}>
          <h2 style={{ fontFamily: "'Instrument Sans', sans-serif", fontSize: '24px', fontWeight: 800, color: '#111827' }}>
            {initialData?.id ? 'Edit Local Event' : 'Add New Local Event'}
          </h2>
          <button className={styles.closeBtn} onClick={onClose}>×</button>
        </div>
        
        <form onSubmit={handleSubmit} className={styles.form} style={{ padding: '0 40px 40px' }}>
          <div style={{ width: '100%', height: '1px', background: '#F3F4F6', marginBottom: '32px' }}></div>
          
          <div className={styles.formGrid} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
            {/* Explicit Date Field */}
            <div className={styles.field} style={{ gridColumn: '1 / span 1' }}>
              <label style={{ color: '#6B7280', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '8px' }}>
                Date
              </label>
              <input
                type="date"
                required
                style={{ 
                  width: '100%',
                  background: '#F9FAFB', 
                  border: '1px solid #E5E7EB', 
                  borderRadius: '12px', 
                  padding: '12px 16px',
                  fontFamily: 'inherit',
                  fontSize: '14px',
                  color: '#111827'
                }}
                value={formData.date || ''}
                onChange={e => setFormData({ ...formData, date: e.target.value })}
              />
            </div>

            {config.formFields.map((field: any) => {
              const isTime = field.label.toLowerCase().includes('time');
              const isDescription = field.label.toLowerCase().includes('description') || field.type === 'textarea';
              
              // Skip "Date" if it's already added or if we want to handle it dynamically
              if (field.label.toLowerCase() === 'date') return null;

              return (
                <div 
                  className={styles.field} 
                  key={field.id} 
                  style={{ 
                    gridColumn: isDescription ? '1 / span 2' : 'auto',
                    marginBottom: '0'
                  }}
                >
                  <label style={{ color: '#6B7280', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '8px' }}>
                    {field.label}
                  </label>
                  {field.type === 'text' && (
                    <input
                      type="text"
                      required
                      style={{ 
                        width: '100%',
                        background: '#F9FAFB', 
                        border: '1px solid #E5E7EB', 
                        borderRadius: '12px', 
                        padding: '12px 16px',
                        fontSize: '14px',
                        color: '#111827'
                      }}
                      value={formData[field.id] || ''}
                      onChange={e => setFormData({ ...formData, [field.id]: e.target.value })}
                      placeholder={isTime ? "e.g. 12:00 PM" : `Enter ${field.label}...`}
                    />
                  )}
                  {field.type === 'dropdown' && (
                    <div style={{ position: 'relative' }}>
                      <select
                        required
                        style={{ 
                          width: '100%',
                          background: '#F9FAFB', 
                          border: '1px solid #E5E7EB', 
                          borderRadius: '12px', 
                          padding: '12px 16px', 
                          appearance: 'none',
                          fontSize: '14px',
                          color: '#111827',
                          paddingRight: '40px'
                        }}
                        value={formData[field.id] || ''}
                        onChange={e => setFormData({ ...formData, [field.id]: e.target.value })}
                      >
                        <option value="">Select {field.label}...</option>
                        {(Array.isArray(field.options) ? field.options : (typeof field.options === 'string' ? field.options.split(',') : [])).map((opt: string) => (
                          <option key={opt} value={opt.trim()}>{opt.trim()}</option>
                        ))}
                      </select>
                      <div style={{ 
                        position: 'absolute', 
                        right: '16px', 
                        top: '50%', 
                        transform: 'translateY(-50%)', 
                        pointerEvents: 'none',
                        color: '#9CA3AF'
                      }}>
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <path d="M2.5 4.5L6 8L9.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                      </div>
                    </div>
                  )}
                  {field.type === 'textarea' && (
                    <textarea
                      style={{ 
                        width: '100%',
                        background: '#F9FAFB', 
                        border: '1px solid #E5E7EB', 
                        borderRadius: '12px', 
                        padding: '12px 16px', 
                        minHeight: '120px',
                        fontSize: '14px',
                        color: '#111827',
                        resize: 'vertical'
                      }}
                      value={formData[field.id] || ''}
                      onChange={e => setFormData({ ...formData, [field.id]: e.target.value })}
                      placeholder={isTime ? "e.g. 12:00 PM" : `Enter ${field.label}...`}
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className={styles.footer} style={{ marginTop: '40px', paddingTop: '24px', borderTop: 'none', gap: '16px' }}>
            <button 
              type="button" 
              className={styles.cancelBtn} 
              onClick={onClose} 
              style={{ 
                borderRadius: '12px', 
                padding: '12px 24px', 
                background: '#fff', 
                border: '1px solid #E5E7EB',
                fontWeight: 600,
                color: '#374151'
              }}
            >
              Cancel
            </button>
            <button 
              type="submit" 
              className={styles.submitBtn} 
              disabled={loading}
              style={{ 
                background: '#111827', 
                color: '#fff', 
                borderRadius: '12px', 
                padding: '12px 32px',
                fontWeight: 700,
                boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                border: 'none',
                cursor: loading ? 'not-allowed' : 'pointer'
              }}
            >
              {loading ? 'Saving...' : initialData?.id ? 'Update Event' : 'Create Event'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default LocalEventModal;
