import { useEffect } from 'react';

export const useThemeApplier = (theme = {}) => {
  useEffect(() => {
    const root = document.documentElement;
    console.log('[POS DEBUG] [ThemeApplier] Applying theme:', JSON.stringify(theme, null, 2));

    // Apply colors from new theme structure
    // Colours are NOT set here: src/theme/posTheme.js is the POS's only colour writer
    // (App.jsx applies it from the design). This hook used to repaint the flat legacy
    // colours over it, which left a dark design with white cards.

    if (theme.typography) {
      const { typography } = theme;
      
      if (typography.fontFamily) {
        const fontUrls = {
          'Inter': 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
          'Roboto': 'https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap',
          'Open Sans': 'https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;500;600;700&display=swap',
          'Poppins': 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap',
          'Montserrat': 'https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&display=swap',
          'Source Sans Pro': 'https://fonts.googleapis.com/css2?family=Source+Sans+Pro:wght@400;600;700&display=swap'
        };

        // Load font if not already loaded
        const fontUrl = fontUrls[typography.fontFamily];
        if (fontUrl && !document.querySelector(`link[href="${fontUrl}"]`)) {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = fontUrl;
          document.head.appendChild(link);
        }

        // Apply font family
        root.style.setProperty('--font-family', `"${typography.fontFamily}", sans-serif`);
        document.body.style.fontFamily = `"${typography.fontFamily}", sans-serif`;
      }
      
      if (typography.fontSize) {
        root.style.setProperty('--font-size', typography.fontSize);
        document.body.style.fontSize = typography.fontSize;
      }
      
      if (typography.fontWeight) {
        root.style.setProperty('--font-weight', typography.fontWeight);
      }
    }

    // Apply effects
    if (theme.effects) {
      const { effects } = theme;
      
      // Border radius
      if (effects.borderRadius) {
        const radiusValues = {
          'none': '0px',
          'small': '4px',
          'medium': '8px',
          'large': '12px',
          'xl': '16px',
          'full': '9999px'
        };

        const radiusValue = radiusValues[effects.borderRadius] || '8px';
        root.style.setProperty('--radius', radiusValue);

        // Apply to common border radius classes
        let style = document.getElementById('theme-border-radius');
        if (!style) {
          style = document.createElement('style');
          style.id = 'theme-border-radius';
          document.head.appendChild(style);
        }
        
        style.textContent = `
          .rounded, .rounded-md, .rounded-lg {
            border-radius: ${radiusValue} !important;
          }
          .rounded-sm {
            border-radius: calc(${radiusValue} * 0.5) !important;
          }
          .rounded-xl {
            border-radius: calc(${radiusValue} * 1.5) !important;
          }
          .rounded-2xl {
            border-radius: calc(${radiusValue} * 2) !important;
          }
        `;
      }
      
      // Shadow intensity
      if (effects.shadowIntensity !== undefined) {
        const shadowValues = {
          0: 'none',
          0.5: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
          1: '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
          1.5: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
          2: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)'
        };
        
        const shadowValue = shadowValues[effects.shadowIntensity] || shadowValues[1];
        root.style.setProperty('--shadow', shadowValue);
        
        let style = document.getElementById('theme-shadows');
        if (!style) {
          style = document.createElement('style');
          style.id = 'theme-shadows';
          document.head.appendChild(style);
        }
        
        style.textContent = `
          .shadow, .shadow-md, .shadow-lg {
            box-shadow: ${shadowValue} !important;
          }
        `;
      }
    }

    // Apply layout
    if (theme.layout) {
      const { layout } = theme;
      
      if (layout.navbarPosition) {
        root.style.setProperty('--navbar-position', layout.navbarPosition);
      }
      
      if (layout.spacingScale) {
        root.style.setProperty('--spacing-scale', layout.spacingScale.toString());
      }
      
      if (layout.maxWidth) {
        root.style.setProperty('--max-width', layout.maxWidth);
      }
    }

    // Update page title
    if (theme.appTitle) {
      document.title = theme.appTitle;
    }

    // Apply business name to relevant elements
    if (theme.businessName) {
      // This can be used by components that need to display the business name
      root.style.setProperty('--business-name', `"${theme.businessName}"`);
    }
  }, [theme]);
};
