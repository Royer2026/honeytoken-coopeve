import streamlit as st
import pandas as pd
from sqlalchemy import create_engine
import os

# Configuración de la página
st.set_page_config(page_title="HoneyToken Coopeve - Panel de Seguridad", layout="wide")

# Estilo personalizado
st.markdown("""
    <style>
    .main {
        background-color: #f8fafc;
    }
    .stMetric {
        background-color: #ffffff;
        padding: 1rem;
        border-radius: 10px;
        box-shadow: 0 2px 4px rgba(0,0,0,0.05);
    }
    </style>
    """, unsafe_allow_html=True)

st.title("🛡️ HoneyToken Coopeve: Panel de Seguridad")
st.markdown("### Monitoreo de Intrusiones y Fuga de Información")

# Conexión a la base de datos SQLite
DATABASE_URL = "sqlite:///C:/Users/royer/HoneyToken_Coopeve/servidor/alerts.db"

def load_data():
    try:
        engine = create_engine(DATABASE_URL)
        query = "SELECT * FROM alerts ORDER BY timestamp DESC"
        df = pd.read_sql(query, engine)
        return df
    except Exception as e:
        st.error(f"Error cargando la base de datos: {e}")
        return pd.DataFrame()

# Cargar datos
df = load_data()

if not df.empty:
    # --- FILA DE MÉTRICAS ---
    col1, col2, col3 = st.columns(3)
    with col1:
        st.metric("Total Alertas", len(df))
    with col2:
        # Contar tokens únicos activados
        tokens_unicos = df['honeytoken_id'].nunique()
        st.metric("Tokens Comprometidos", tokens_unicos)
    with col3:
        # El último ataque
        ultima_fecha = df['timestamp'].max()
        st.metric("Última Alerta", str(ultima_fecha).split(' ')[0])

    st.divider()

    # --- FILTROS ---
    st.subheader("🔍 Filtrar Alertas")
    col_f1, col_f2 = st.columns(2)
    with col_f1:
        filtro_token = st.selectbox("Filtrar por HoneyToken", ["Todos"] + list(df['honeytoken_id'].unique()))
    with col_f2:
        filtro_estado = st.selectbox("Filtrar por Estado", ["Todos"] + list(df['status'].unique()))

    # Aplicar filtros
    df_filtered = df.copy()
    if filtro_token != "Todos":
        df_filtered = df_filtered[df_filtered['honeytoken_id'] == filtro_token]
    if filtro_estado != "Todos":
        df_filtered = df_filtered[df_filtered['status'] == filtro_estado]

    # --- TABLA DE DATOS ---
    st.subheader("📋 Historial Detallado de Intrusiones")
    st.dataframe(df_filtered, use_container_width=True)

    # --- BOTÓN DE EXPORTACIÓN ---
    csv = df_filtered.to_csv(index=False).encode('utf-8')
    st.download_button(
        label="📥 Exportar Reporte CSV",
        data=csv,
        file_name='reporte_seguridad_coopeve.csv',
        mime='text/csv',
    )
else:
    st.info("No se han detectado intrusiones aún. El sistema está monitoreando...")
    st.image("https://cdn-icons-png.flaticon.com/512/564/564619.png", width=100)
